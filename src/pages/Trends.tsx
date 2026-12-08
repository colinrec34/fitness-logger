import { useEffect, useMemo, useRef, useState } from "react";
import { Link } from "react-router-dom";
import { useQuery } from "@tanstack/react-query";
import { Bar, BarChart, CartesianGrid, Legend, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import { format } from "date-fns";

import { countsAsWorkout } from "../api/client";
import { keys, useTimeline } from "../api/hooks";
import { getAdherence } from "../api/schedule";
import { useAuth } from "../context/AuthContext";
import { dayKey, heatLevel, heatmapWeeks, volumeBuckets, weeklyAdherence, windowStart } from "../lib/trends";
import type { HeatCell, Period, VolumeMetric } from "../lib/trends";

const WEEKS = 53; // calendar columns: a year, ending with the current week

// Chart colours, chosen for the slate-800 card surface. Activities take the
// categorical colours in their Settings order; any past the seventh share OTHER.
const SURFACE = "#1e293b";
const SERIES = ["#338ced", "#e76624", "#00a888", "#d28e05", "#e24d8b", "#0aac23", "#9887ef"];
const OTHER = "#64748b";
// One hue, brighter = more sessions that day; the first is "none".
const HEAT = ["#334155", "#1757ac", "#338ced", "#9dc8f7"];
const AXIS = "#94a3b8";

const card = "bg-slate-800 rounded-xl p-4 shadow-md";

const METRICS: Record<VolumeMetric, { title: string; unit: string; empty: string }> = {
  sessions: { title: "Sessions", unit: "sessions", empty: "No workouts logged in this period." },
  hours: { title: "Hours", unit: "hrs", empty: "No workouts with a duration logged in this period." },
  miles: { title: "Miles", unit: "mi", empty: "No runs or hikes logged in this period." },
};
const round1 = (n: number) => Math.round(n * 10) / 10;
const toggle = (on: boolean, i: number, last: number) =>
  `px-3 py-1 text-xs font-medium ${i === 0 ? "rounded-l" : i === last ? "rounded-r" : ""} ${
    on ? "bg-blue-600 text-white" : "bg-slate-700 text-gray-300 hover:bg-slate-600"
  }`;

function Stat({ label, value, hint }: { label: string; value: string | number; hint?: string }) {
  return (
    <div className={card}>
      <div className="text-sm text-gray-400">{label}</div>
      <div className="text-3xl font-bold text-white">{value}</div>
      {hint && <div className="text-xs text-gray-400 mt-1">{hint}</div>}
    </div>
  );
}

function Calendar({ weeks, nameOf }: { weeks: HeatCell[][]; nameOf: (slug: string) => string }) {
  const [hover, setHover] = useState<HeatCell | null>(null);
  // On a narrow screen the year doesn't fit: start at the recent end.
  const scroller = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const el = scroller.current;
    if (el) el.scrollLeft = el.scrollWidth;
  }, [weeks.length]);
  const describe = (cell: HeatCell) =>
    `${format(cell.day, "EEE, MMM d, yyyy")}: ${cell.count === 0 ? "no workouts" : cell.slugs.map(nameOf).join(", ")}`;

  return (
    <div>
      <div ref={scroller} className="overflow-x-auto scroll-hide">
        <div className="inline-flex gap-[3px]" onMouseLeave={() => setHover(null)}>
          <div className="flex flex-col gap-[3px] pt-4 pr-1 text-[10px] leading-3 text-gray-400">
            {["Mon", "", "Wed", "", "Fri", "", "Sun"].map((d, i) => (
              <div key={i} className="h-3">
                {d}
              </div>
            ))}
          </div>
          {weeks.map((week) => {
            // Label the column in which a month begins.
            const first = week.find((c) => c.day.getDate() === 1);
            return (
              <div key={week[0].date} className="flex flex-col gap-[3px]">
                <div className="h-3 text-[10px] leading-3 text-gray-400 w-3 overflow-visible whitespace-nowrap">
                  {first ? format(first.day, "MMM") : ""}
                </div>
                {week.map((cell) =>
                  cell.future ? (
                    <div key={cell.date} className="w-3 h-3" />
                  ) : (
                    <div
                      key={cell.date}
                      role="img"
                      aria-label={describe(cell)}
                      title={describe(cell)}
                      onMouseEnter={() => setHover(cell)}
                      onClick={() => setHover(cell)}
                      className="w-3 h-3 rounded-sm hover:ring-1 hover:ring-white"
                      style={{ backgroundColor: HEAT[heatLevel(cell.count)] }}
                    />
                  )
                )}
              </div>
            );
          })}
        </div>
      </div>
      <div className="flex flex-wrap items-center justify-between gap-2 mt-3 text-xs text-gray-400">
        <span className="min-h-4 text-gray-300">{hover ? describe(hover) : "Hover or tap a day to see what you did."}</span>
        <span className="flex items-center gap-1">
          None
          {HEAT.map((color, i) => (
            <span key={color} className="w-3 h-3 rounded-sm inline-block" style={{ backgroundColor: color }} title={["No workouts", "1 session", "2 sessions", "3 or more"][i]} />
          ))}
          3+ sessions
        </span>
      </div>
    </div>
  );
}

const tooltipBox = "bg-slate-700 text-white p-2 rounded shadow-md text-sm";

export default function Trends() {
  const { activities } = useAuth();
  // Fixed for the life of the page so query keys stay stable.
  const today = useMemo(() => new Date(), []);
  const from = useMemo(() => windowStart(today, WEEKS), [today]);
  const [period, setPeriod] = useState<Period>("week");
  const [metric, setMetric] = useState<VolumeMetric>("sessions");

  const timelineQuery = useTimeline(from);
  const range = { from: dayKey(windowStart(today, 52)), to: dayKey(today) };
  const adherenceQuery = useQuery({
    queryKey: keys.adherenceRange(range.from, range.to),
    queryFn: () => getAdherence(range.from, range.to),
  });

  // Workout activities in Settings order; weight (and anything switched off
  // as a workout) is left out of every chart here.
  const workouts = useMemo(
    () => activities.filter(countsAsWorkout).sort((a, b) => a.placement_row - b.placement_row || a.placement_col - b.placement_col),
    [activities]
  );
  const nameOf = (slug: string) => workouts.find((a) => a.slug === slug)?.display_name ?? slug;
  const entries = useMemo(() => {
    const slugs = new Set(workouts.map((a) => a.slug));
    return (timelineQuery.data ?? []).filter((e) => slugs.has(e.slug));
  }, [timelineQuery.data, workouts]);

  const weeks = useMemo(() => heatmapWeeks(entries, today, WEEKS), [entries, today]);
  const activeDays = weeks.flat().filter((c) => c.count > 0).length;

  const buckets = useMemo(() => volumeBuckets(entries, period, today, 12, metric), [entries, period, today, metric]);
  // Colours follow the activities logged this year, so they stay put when
  // the measure changes; a series is drawn only if it has something to show.
  const logged = workouts.filter((a) => entries.some((e) => e.slug === a.slug));
  const shown = (slug: string) => buckets.some((b) => (b.counts[slug] ?? 0) > 0);
  const named = logged.slice(0, SERIES.length);
  const folded = logged.slice(SERIES.length).map((a) => a.slug);
  const volumeData = buckets.map((b) => ({
    label: format(b.start, period === "week" ? "MMM d" : "MMM yyyy"),
    total: b.total,
    ...Object.fromEntries(Object.entries(b.counts).map(([slug, n]) => [slug, round1(n)])),
    __other: round1(folded.reduce((n, slug) => n + (b.counts[slug] ?? 0), 0)),
  }));

  const adherence = adherenceQuery.data;
  const adherenceWeeks = useMemo(() => weeklyAdherence(adherence?.days ?? []), [adherence]);
  const planned = adherenceWeeks.reduce((n, w) => n + w.planned, 0);
  const kept = adherenceWeeks.reduce((n, w) => n + w.done, 0);

  if (timelineQuery.isPending) return <p className="p-6 text-gray-400 italic">Loading trends...</p>;
  if (timelineQuery.isError) return <p className="p-6 text-red-400 italic">Couldn't load your history. Please refresh.</p>;

  return (
    <div className="px-4 sm:px-6 lg:px-8 max-w-screen-xl mx-auto space-y-6 pb-16">
      <div>
        <h1 className="text-3xl font-bold text-white">📊 Trends</h1>
        <p className="text-gray-400">
          The past year of workouts. Weight logs and activities you've marked as not a workout in{" "}
          <Link to="/settings" className="text-blue-400 hover:underline">
            Settings
          </Link>{" "}
          aren't counted.
        </p>
      </div>

      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        <Stat label="Workouts" value={entries.length} hint="past year" />
        <Stat label="Active days" value={activeDays} hint={`of ${weeks.flat().filter((c) => !c.future).length}`} />
        <Stat label="Per week" value={(entries.length / WEEKS).toFixed(1)} hint="average sessions" />
        <Stat
          label="Current streak"
          value={adherence?.timezone ? adherence.currentStreak : "—"}
          hint={adherence?.timezone ? `best ${adherence.bestStreak} · schedule days kept` : "needs a weekly schedule"}
        />
      </div>

      <section className={card}>
        <h2 className="text-xl font-semibold text-white mb-3">Workout calendar</h2>
        {entries.length === 0 ? <p className="text-gray-400 italic">No workouts logged in the past year.</p> : <Calendar weeks={weeks} nameOf={nameOf} />}
      </section>

      <section className={card}>
        <div className="flex flex-wrap items-center justify-between gap-2 mb-3">
          <h2 className="text-xl font-semibold text-white">
            {METRICS[metric].title} per {period}
          </h2>
          <div className="flex flex-wrap gap-2">
            <div className="flex" role="group" aria-label="Measure">
              {(["sessions", "hours", "miles"] as const).map((m, i) => (
                <button key={m} type="button" aria-pressed={metric === m} onClick={() => setMetric(m)} className={toggle(metric === m, i, 2)}>
                  {METRICS[m].title}
                </button>
              ))}
            </div>
            <div className="flex" role="group" aria-label="Group sessions by">
              {(["week", "month"] as const).map((p, i) => (
                <button key={p} type="button" aria-pressed={period === p} onClick={() => setPeriod(p)} className={toggle(period === p, i, 1)}>
                  {p === "week" ? "12 weeks" : "12 months"}
                </button>
              ))}
            </div>
          </div>
        </div>
        {metric === "hours" && <p className="text-sm text-gray-400 mb-2">Counts only sessions logged with a duration; lifting sessions have none.</p>}
        {volumeData.every((b) => b.total === 0) ? (
          <p className="text-gray-400 italic">{METRICS[metric].empty}</p>
        ) : (
          <ResponsiveContainer width="100%" height={300}>
            <BarChart data={volumeData} margin={{ top: 5, right: 10, bottom: 0, left: -20 }}>
              <CartesianGrid stroke="#334155" strokeDasharray="3 3" vertical={false} />
              <XAxis dataKey="label" stroke={AXIS} fontSize={12} tickMargin={6} />
              <YAxis stroke={AXIS} fontSize={12} allowDecimals={metric !== "sessions"} />
              <Tooltip
                cursor={{ fill: "#ffffff", fillOpacity: 0.06 }}
                content={({ active, payload, label }) => {
                  if (!active || !payload?.length) return null;
                  const rows = payload.filter((p) => Number(p.value) > 0);
                  return (
                    <div className={tooltipBox}>
                      <div className="font-semibold">
                        {period === "week" ? `Week of ${label}` : label} · {round1(rows.reduce((n, p) => n + Number(p.value), 0))} {METRICS[metric].unit}
                      </div>
                      {rows.map((p) => (
                        <div key={String(p.dataKey)} className="flex items-center gap-2">
                          <span className="w-2.5 h-2.5 rounded-sm inline-block" style={{ backgroundColor: p.color }} />
                          {p.name}: {p.value}
                        </div>
                      ))}
                    </div>
                  );
                }}
              />
              <Legend wrapperStyle={{ fontSize: 12, color: "#e2e8f0" }} formatter={(value) => <span className="text-gray-200">{value}</span>} />
              {named.map(
                (a, i) =>
                  shown(a.slug) && (
                    <Bar key={a.slug} dataKey={a.slug} name={a.display_name} stackId="sessions" fill={SERIES[i]} stroke={SURFACE} strokeWidth={2} maxBarSize={36} />
                  )
              )}
              {folded.length > 0 && <Bar dataKey="__other" name="Other" stackId="sessions" fill={OTHER} stroke={SURFACE} strokeWidth={2} maxBarSize={36} />}
            </BarChart>
          </ResponsiveContainer>
        )}
      </section>

      <section className={card}>
        <h2 className="text-xl font-semibold text-white mb-1">Schedule adherence</h2>
        {adherenceQuery.isPending ? (
          <p className="text-gray-400 italic">Loading...</p>
        ) : adherenceQuery.isError ? (
          <p className="text-red-400 italic">Couldn't load your schedule history.</p>
        ) : !adherence?.timezone ? (
          <p className="text-gray-400">
            You haven't set a weekly schedule yet.{" "}
            <Link to="/settings#schedule" className="text-blue-400 hover:underline">
              Plan your week in Settings
            </Link>{" "}
            to track how well you stick to it.
          </p>
        ) : adherenceWeeks.length === 0 ? (
          <p className="text-gray-400 italic">No planned workout days have come due yet.</p>
        ) : (
          <>
            <p className="text-sm text-gray-400 mb-3">
              Planned workout days kept each week: {kept} of {planned} ({Math.round((kept / planned) * 100)}%) since{" "}
              {format(new Date(`${adherenceWeeks[0].start}T00:00:00`), "MMM d, yyyy")}.
            </p>
            <ResponsiveContainer width="100%" height={240}>
              <BarChart data={adherenceWeeks} margin={{ top: 5, right: 10, bottom: 0, left: -10 }}>
                <CartesianGrid stroke="#334155" strokeDasharray="3 3" vertical={false} />
                <XAxis dataKey="start" stroke={AXIS} fontSize={12} tickMargin={6} tickFormatter={(d) => format(new Date(`${d}T00:00:00`), "MMM d")} />
                <YAxis stroke={AXIS} fontSize={12} domain={[0, 100]} ticks={[0, 50, 100]} tickFormatter={(v) => `${v}%`} />
                <Tooltip
                  cursor={{ fill: "#ffffff", fillOpacity: 0.06 }}
                  content={({ active, payload }) => {
                    const week = active ? (payload?.[0]?.payload as (typeof adherenceWeeks)[number] | undefined) : undefined;
                    if (!week) return null;
                    return (
                      <div className={tooltipBox}>
                        <div className="font-semibold">Week of {format(new Date(`${week.start}T00:00:00`), "MMM d, yyyy")}</div>
                        <div>
                          {week.done} of {week.planned} planned days kept ({week.percent}%)
                        </div>
                        {week.bonus > 0 && <div className="text-gray-300">+{week.bonus} on rest days</div>}
                      </div>
                    );
                  }}
                />
                <Bar dataKey="percent" name="Planned days kept" fill={SERIES[0]} radius={[4, 4, 0, 0]} maxBarSize={24} minPointSize={2} />
              </BarChart>
            </ResponsiveContainer>
          </>
        )}
      </section>
    </div>
  );
}
