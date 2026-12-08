import { lazy, Suspense, useState } from "react";
import { Link } from "react-router-dom";
import { useAuth } from "../context/AuthContext";
import { useLatestLogTimes } from "../api/hooks";
import { activityCards } from "./activities/registry";

import ThisWeekCard from "../components/ThisWeekCard";

const AthleticProfile = lazy(() => import("../components/profile/AthleticProfile"));

const heading = "text-xl sm:text-2xl font-semibold mb-4 text-white";
const placeholder = <div className="bg-slate-800 rounded-lg p-6 h-40 animate-pulse" />;

// The dashboard: this week's plan on top, then the latest log of each
// activity (left) beside the athletic profile of stats and records (right).
export default function Home() {
  const { activities } = useAuth();
  // Phones show one column at a time; wide screens show both.
  const [tab, setTab] = useState<"activities" | "profile">("activities");
  // slug -> most recent log time (ms). null while loading; {} if the request
  // failed, which leaves the cards in their Settings order.
  const latestQuery = useLatestLogTimes();
  const latest: Record<string, number> | null = latestQuery.isPending
    ? null
    : Object.fromEntries((latestQuery.data ?? []).map((r) => [r.slug, Date.parse(r.datetime)]));

  // One card per activity, most recently logged first; never-logged ones go
  // last in Settings order (Array.sort is stable). Weight is a measurement,
  // not a session: it lives in the profile.
  const cards = activities
    .filter((a) => a.is_active && a.slug !== "weight" && activityCards[a.slug])
    .sort((a, b) => a.placement_row - b.placement_row || a.placement_col - b.placement_col)
    .sort((a, b) => (latest?.[b.slug] ?? -Infinity) - (latest?.[a.slug] ?? -Infinity));

  return (
    <div className="px-4 sm:px-6 lg:px-8 max-w-screen-2xl mx-auto pb-16">
      <section className="mb-10">
        <h2 className={heading}>🗓️ This Week</h2>
        <ThisWeekCard />
      </section>

      <div className="lg:hidden flex mb-6" role="group" aria-label="Dashboard section">
        {(["activities", "profile"] as const).map((t) => (
          <button
            key={t}
            type="button"
            aria-pressed={tab === t}
            onClick={() => setTab(t)}
            className={`flex-1 py-2 text-sm font-medium first:rounded-l last:rounded-r ${
              tab === t ? "bg-blue-600 text-white" : "bg-slate-700 text-gray-300 hover:bg-slate-600"
            }`}
          >
            {t === "activities" ? "🏅 Activities" : "🧬 Athletic Profile"}
          </button>
        ))}
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 items-start">
        <section className={`lg:col-span-7 ${tab === "activities" ? "" : "hidden lg:block"}`} aria-label="Activities">
          <h2 className={`${heading} hidden lg:block`}>🏅 Activities</h2>
          {latest === null ? (
            <p className="text-gray-400">Loading…</p>
          ) : cards.length > 0 ? (
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              {cards.map((a) => {
                const Card = activityCards[a.slug];
                return (
                  // Each card loads its own code; one slow card doesn't hold up the rest.
                  <Suspense key={a.slug} fallback={placeholder}>
                    <Card />
                  </Suspense>
                );
              })}
            </div>
          ) : (
            <p className="text-gray-400">
              No activities yet.{" "}
              <Link to="/settings" className="text-blue-400 hover:underline">
                Add one in Settings
              </Link>
              .
            </p>
          )}
        </section>

        <section className={`lg:col-span-5 ${tab === "profile" ? "" : "hidden lg:block"}`} aria-label="Athletic profile">
          <h2 className={`${heading} hidden lg:block`}>🧬 Athletic Profile</h2>
          <Suspense fallback={placeholder}>
            <AthleticProfile />
          </Suspense>
        </section>
      </div>
    </div>
  );
}
