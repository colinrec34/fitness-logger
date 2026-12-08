import { Suspense } from "react";
import { Link } from "react-router-dom";
import { useAuth } from "../context/AuthContext";
import { useLatestLogTimes } from "../api/hooks";
import { activityCards as cardComponents, progressSlugs } from "./activities/registry";

import CardGrid from "../components/CardGrid";
import ThisWeekCard from "../components/ThisWeekCard";

export default function Home() {
  const { activities } = useAuth();
  // slug -> most recent log time (ms). null while loading; {} if the request
  // failed, which leaves the outdoor cards in their Settings order.
  const latestQuery = useLatestLogTimes();
  const latest: Record<string, number> | null = latestQuery.isPending
    ? null
    : Object.fromEntries((latestQuery.data ?? []).map((r) => [r.slug, Date.parse(r.datetime)]));

  const sorted = activities
    .filter((a) => a.is_active && cardComponents[a.slug])
    .sort((a, b) => {
      if (a.placement_row === b.placement_row) {
        return a.placement_col - b.placement_col;
      }
      return a.placement_row - b.placement_row;
    });

  const progress = sorted.filter((a) => progressSlugs.has(a.slug));
  // Outdoor cards: most recently logged first. Never-logged activities go last,
  // keeping their Settings order (Array.sort is stable).
  const outdoor = sorted
    .filter((a) => !progressSlugs.has(a.slug))
    .sort((a, b) => (latest?.[b.slug] ?? -Infinity) - (latest?.[a.slug] ?? -Infinity));

  return (
    <div className="px-4 sm:px-6 lg:px-8 max-w-screen-xl mx-auto">
      <section className="mb-12">
        <h2 className="text-xl sm:text-2xl font-semibold mb-4 text-white">
          🗓️ This Week
        </h2>
        <ThisWeekCard />
      </section>

      <section className="mb-12">
        <h2 className="text-xl sm:text-2xl font-semibold mb-4 text-white">
          📈 Your Progress
        </h2>
        {progress.length > 0 ? (
          <CardGrid cols="grid-cols-1 md:grid-cols-2 gap-4">
            {progress.map((a) => {
              const Card = cardComponents[a.slug];
              return (
                // Each card loads its own code; one slow card doesn't hold up the rest.
                <Suspense key={a.slug} fallback={<div className="bg-slate-800 rounded-lg p-6 h-40 animate-pulse" />}>
                  <Card />
                </Suspense>
              );
            })}
          </CardGrid>
        ) : (
          <p className="text-gray-400">
            No progress activities yet.{" "}
            <Link to="/settings" className="text-blue-400 hover:underline">
              Add one in Settings
            </Link>
            .
          </p>
        )}
      </section>

      <section className="mb-20">
        <h2 className="text-xl sm:text-2xl font-semibold mb-4 text-white">
          🌲 Latest Outdoor Activity
        </h2>
        {latest === null ? (
          <p className="text-gray-400">Loading…</p>
        ) : outdoor.length > 0 ? (
          <CardGrid cols="grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
            {outdoor.map((a) => {
              const Card = cardComponents[a.slug];
              return (
                // Each card loads its own code; one slow card doesn't hold up the rest.
                <Suspense key={a.slug} fallback={<div className="bg-slate-800 rounded-lg p-6 h-40 animate-pulse" />}>
                  <Card />
                </Suspense>
              );
            })}
          </CardGrid>
        ) : (
          <p className="text-gray-400">
            No outdoor activities yet.{" "}
            <Link to="/settings" className="text-blue-400 hover:underline">
              Add one in Settings
            </Link>
            .
          </p>
        )}
      </section>
    </div>
  );
}
