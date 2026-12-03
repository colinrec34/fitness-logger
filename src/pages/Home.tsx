import { useEffect, useState } from "react";
import { useAuth } from "../context/AuthContext";
import { apiFetch } from "../api/supabaseClient";

import WeightProgress from "./activities/weight/WeightHomeCard";
import LiftProgress from "./activities/lifting/LiftingHomeCard";
import HikeProgress from "./activities/hiking/HikingHomeCard";
import RunProgress from "./activities/running/RunningHomeCard";
import SurfProgress from "./activities/surfing/SurfingHomeCard";
import SnorkelingProgress from "./activities/snorkeling/SnorkelingHomeCard";
import SkiingProgress from "./activities/skiing/SkiingHomeCard";
import GolfingProgress from "./activities/golfing/GolfingHomeCard";
import BasketballProgress from "./activities/basketball/BasketballHomeCard";
import VolleyballProgress from "./activities/volleyball/VolleyballHomeCard";
import TennisProgress from "./activities/tennis/TennisHomeCard";

import CardGrid from "../components/CardGrid";
import ThisWeekCard from "../components/ThisWeekCard";

const cardComponents: Record<string, React.FC> = {
  weight: WeightProgress,
  lifting: LiftProgress,
  running: RunProgress,
  golfing: GolfingProgress,
  hiking: HikeProgress,
  surfing: SurfProgress,
  skiing: SkiingProgress,
  snorkeling: SnorkelingProgress,
  basketball: BasketballProgress,
  volleyball: VolleyballProgress,
  tennis: TennisProgress,
};

const progressSlugs = new Set(["weight", "lifting"]);

export default function Home() {
  const { activities } = useAuth();
  // slug -> most recent log time (ms). null while loading; {} if the request
  // failed, which leaves the outdoor cards in their Settings order.
  const [latest, setLatest] = useState<Record<string, number> | null>(null);

  useEffect(() => {
    apiFetch("/logs/latest")
      .then((rows: { slug: string; datetime: string }[]) =>
        setLatest(Object.fromEntries(rows.map((r) => [r.slug, Date.parse(r.datetime)])))
      )
      .catch((err) => {
        console.error("Error fetching latest logs:", err);
        setLatest({});
      });
  }, []);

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
              return <Card key={a.slug} />;
            })}
          </CardGrid>
        ) : (
          <p className="text-gray-400">No progress activities yet.</p>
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
              return <Card key={a.slug} />;
            })}
          </CardGrid>
        ) : (
          <p className="text-gray-400">No outdoor activities yet.</p>
        )}
      </section>
    </div>
  );
}
