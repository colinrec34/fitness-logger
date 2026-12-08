import { useQuery } from "@tanstack/react-query";
import { Link } from "react-router-dom";
import { WEEKDAYS, getAdherence } from "../api/schedule";
import type { Adherence, AdherenceDay, DayStatus, PlannedDay } from "../api/schedule";
import { useAuth } from "../context/AuthContext";
import { keys } from "../api/hooks";

const STATUS_STYLE: Record<DayStatus, { icon: string; label: string; className: string }> = {
  met: { icon: "✅", label: "Done", className: "bg-green-600/30 border-green-500" },
  swapped: { icon: "🔁", label: "Did something else", className: "bg-green-600/20 border-green-700" },
  bonus: { icon: "⭐", label: "Bonus workout", className: "bg-yellow-500/20 border-yellow-500" },
  rest: { icon: "💤", label: "Rest day", className: "bg-slate-700/50 border-slate-600" },
  pending: { icon: "⏳", label: "Today, not done yet", className: "bg-blue-500/20 border-blue-400" },
  missed: { icon: "❌", label: "Missed", className: "bg-red-600/20 border-red-600" },
  upcoming: { icon: "·", label: "Upcoming", className: "bg-slate-800 border-slate-600" },
  unscheduled: { icon: "–", label: "Before your schedule started", className: "bg-slate-800 border-slate-700" },
};

export default function ThisWeekCard() {
  const { activities } = useAuth();
  // Shares a cache key that log writes invalidate, so the week and streak
  // are current after logging a workout.
  const { data, error: queryError } = useQuery<Adherence>({ queryKey: keys.adherence, queryFn: () => getAdherence() });
  const error = queryError ? queryError.message || "Failed to load schedule." : null;

  const nameOf = (slug: string) => activities.find((a) => a.slug === slug)?.display_name ?? slug;
  const describe = (planned: PlannedDay | null) =>
    planned === null ? "No plan" : planned === "rest" ? "Rest" : planned === "any" ? "Any workout" : planned.map(nameOf).join(" or ");

  if (error) return <p className="text-red-400">{error}</p>;
  if (!data) return <div className="bg-slate-800 rounded-lg p-6 shadow-lg text-gray-400">Loading this week…</div>;

  if (!data.today) {
    return (
      <div className="bg-slate-800 rounded-lg p-6 shadow-lg text-white">
        <h2 className="text-xl font-bold mb-1">No workout schedule yet</h2>
        <p className="text-gray-400 mb-4">Plan your week and the dashboard will track whether you hit it.</p>
        <Link to="/settings#schedule" className="bg-blue-500 px-4 py-2 rounded text-white hover:bg-blue-400 inline-block">
          Set up schedule
        </Link>
      </div>
    );
  }

  const today = data.days.find((d) => d.date === data.today);

  return (
    <div className="bg-slate-800 rounded-lg p-6 shadow-lg text-white">
      <div className="flex flex-wrap items-start justify-between gap-4 mb-4">
        <div>
          <p className="text-sm text-gray-400">Today</p>
          <TodayLine day={today} describe={describe} nameOf={nameOf} />
        </div>
        <div className="sm:text-right">
          <p className="text-3xl font-bold">🔥 {data.currentStreak}</p>
          <p className="text-xs text-gray-400">day streak · best {data.bestStreak}</p>
        </div>
      </div>

      <div className="grid grid-cols-7 gap-1 sm:gap-2">
        {data.days.map((d) => {
          const style = STATUS_STYLE[d.status];
          const isToday = d.date === data.today;
          const tooltip = `${WEEKDAYS[d.weekday - 1].long}: ${describe(d.planned)} · ${style.label}${
            d.done.length ? ` (${d.done.map(nameOf).join(", ")})` : ""
          }`;
          return (
            <div
              key={d.date}
              title={tooltip}
              className={`rounded-md border p-1 sm:p-2 text-center ${style.className} ${isToday ? "ring-2 ring-white/60" : ""}`}
            >
              <p className="text-[10px] sm:text-xs text-gray-300">{WEEKDAYS[d.weekday - 1].short}</p>
              <p className="text-lg sm:text-xl leading-tight" aria-label={style.label}>
                {style.icon}
              </p>
              <p className="hidden sm:block text-[10px] text-gray-400 truncate">
                {d.planned === "rest" ? "Rest" : d.planned === "any" ? "Any" : d.planned?.map(nameOf).join("/") ?? ""}
              </p>
            </div>
          );
        })}
      </div>

      <div className="mt-3 text-right">
        <Link to="/settings#schedule" className="text-xs text-gray-400 hover:text-white">
          Edit schedule →
        </Link>
      </div>
    </div>
  );
}

function TodayLine({
  day,
  describe,
  nameOf,
}: {
  day: AdherenceDay | undefined;
  describe: (p: PlannedDay | null) => string;
  nameOf: (slug: string) => string;
}) {
  if (!day) return null;
  const done = day.done.map(nameOf).join(", ");
  switch (day.status) {
    case "met":
      return <p className="text-lg font-semibold">✅ Done: {done}</p>;
    case "swapped":
      return <p className="text-lg font-semibold">🔁 Did {done} instead of {describe(day.planned)}</p>;
    case "bonus":
      return <p className="text-lg font-semibold">⭐ Bonus workout on a rest day: {done}</p>;
    case "rest":
      return <p className="text-lg font-semibold">💤 Rest day</p>;
    default:
      // pending: link straight to the planned activity's log page(s).
      return (
        <p className="text-lg font-semibold">
          ⏳{" "}
          {Array.isArray(day.planned) ? (
            day.planned.map((slug, i) => (
              <span key={slug}>
                {i > 0 && " or "}
                <Link to={`/${slug}`} className="text-blue-300 hover:underline">
                  {nameOf(slug)}
                </Link>
              </span>
            ))
          ) : (
            "Any workout"
          )}{" "}
          <span className="text-gray-400 font-normal">· not logged yet</span>
        </p>
      );
  }
}
