// The top of a run/hike page: records, weekly mileage against a goal, and
// (for runs) pace over the past year.
import { useMemo, useState } from "react";
import type { FormEvent, ReactNode } from "react";
import { Bar, BarChart, CartesianGrid, Line, LineChart, ReferenceLine, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import { format } from "date-fns";

import { updateActivity } from "../../../api/client";
import type { LogRow } from "../../../api/client";
import { useAuth } from "../../../context/AuthContext";
import { formatPace } from "../../../lib/format";
import { toast } from "../../../lib/toast";

import { paceSeries, routeRecords, weeklyGoal, weeklyMiles } from "./records";
import type { RouteConfig, RouteLogData } from "./types";

const card = "bg-slate-800 rounded-xl p-4 shadow-md";
const AXIS = "#94a3b8";
const BLUE = "#338ced";
const tooltipBox = "bg-slate-700 text-white p-2 rounded shadow-md text-sm";
const WEEKS = 12;

const day = (iso: string | number) => format(new Date(iso), "MMM d, yyyy");
const localDay = (key: string) => {
  const [y, m, d] = key.split("-").map(Number);
  return new Date(y, m - 1, d);
};
const whole = (n: number) => Math.round(n).toLocaleString();
const clock = (secondsPerMile: number) => formatPace(secondsPerMile, 1).replace(" / mi", "");

interface Props {
  config: RouteConfig;
  logs: LogRow<RouteLogData>[];
  // Scroll the page to an outing (a record was clicked).
  onSelect: (id: string) => void;
}

export default function RouteInsights({ config, logs, onSelect }: Props) {
  const today = useMemo(() => new Date(), []);
  const records = useMemo(() => routeRecords(logs, today), [logs, today]);
  const weeks = useMemo(() => weeklyMiles(logs, today, WEEKS), [logs, today]);
  const pace = useMemo(() => {
    const since = today.getTime() - 365 * 86400000;
    return paceSeries(logs).filter((p) => p.time >= since);
  }, [logs, today]);
  // Round pace ticks (multiples of 30 s) with room around the data, even
  // when every run was the same pace.
  const paceTicks = useMemo(() => {
    if (pace.length === 0) return [0, 30];
    const lo = Math.floor((Math.min(...pace.map((p) => p.pace)) - 10) / 30) * 30;
    const hi = Math.ceil((Math.max(...pace.map((p) => p.pace)) + 10) / 30) * 30;
    const step = Math.max(1, Math.ceil((hi - lo) / 30 / 5)) * 30;
    const ticks = [];
    for (let t = lo; t < hi + step; t += step) ticks.push(t);
    return ticks;
  }, [pace]);
  const noun = config.singular.toLowerCase();
  const plural = config.plural.toLowerCase();
  const counted = (n: number) => `${n} ${n === 1 ? noun : plural}`;

  if (logs.length === 0) return null;

  const outing = (label: string, value: string, record: { id: string; date: string; name?: string }) => (
    <Row key={label} label={label} value={value}>
      <button type="button" onClick={() => onSelect(record.id)} className="text-blue-400 hover:underline text-left">
        {record.name ? `${record.name} · ` : ""}
        {day(record.date)}
      </button>
    </Row>
  );

  return (
    <div className={`grid grid-cols-1 ${config.pace ? "lg:grid-cols-3" : "lg:grid-cols-2"} gap-6 mb-6`}>
      <section className={card} aria-label="Records">
        <h2 className="text-lg font-semibold text-white mb-2">Records</h2>
        <ul className="divide-y divide-slate-700">
          {records.longest && outing(`Longest ${noun}`, `${records.longest.value.toFixed(2)} mi`, records.longest)}
          {records.mostClimb && outing("Most climb", `${whole(records.mostClimb.value)} ft`, records.mostClimb)}
          {config.pace &&
            records.fastest.map((f) => f.record && outing(`Best pace, ${f.label} or longer`, formatPace(f.record.value, 1), f.record))}
          {records.biggestWeek && (
            <Row label="Biggest week" value={`${records.biggestWeek.miles.toFixed(1)} mi`}>
              Week of {day(localDay(records.biggestWeek.start).getTime())} · {counted(records.biggestWeek.count)}
            </Row>
          )}
          {records.biggestMonth && (
            <Row label="Biggest month" value={`${records.biggestMonth.miles.toFixed(1)} mi`}>
              {format(localDay(records.biggestMonth.start), "MMMM yyyy")} · {counted(records.biggestMonth.count)}
            </Row>
          )}
          {records.averageHeartRate !== null && <Row label="Average heart rate" value={`${records.averageHeartRate} bpm`} />}
        </ul>
        {config.pace && (
          <p className="text-xs text-gray-400 mt-3">
            Paces are whole-run averages (there are no split times), so "5 km or longer" is your fastest run of at least 5 km, not your
            fastest 5 km inside a longer run.
          </p>
        )}
      </section>

      <WeeklyMileage config={config} weeks={weeks} />

      {config.pace && (
        <section className={card} aria-label="Pace">
          <h2 className="text-lg font-semibold text-white mb-1">Pace, past year</h2>
          <p className="text-sm text-gray-400 mb-2">Average pace of each run of a mile or more. Higher is faster.</p>
          {pace.length < 2 ? (
            <p className="text-gray-400 italic">Needs at least two runs in the past year.</p>
          ) : (
            <ResponsiveContainer width="100%" height={240}>
              <LineChart data={pace} margin={{ top: 5, right: 10, bottom: 0, left: 0 }}>
                <CartesianGrid stroke="#334155" strokeDasharray="3 3" vertical={false} />
                <XAxis
                  dataKey="time"
                  type="number"
                  scale="time"
                  domain={["dataMin", "dataMax"]}
                  stroke={AXIS}
                  fontSize={12}
                  tickMargin={6}
                  minTickGap={40}
                  tickFormatter={(t) => format(new Date(t), "MMM d")}
                />
                <YAxis
                  reversed
                  width={44}
                  stroke={AXIS}
                  fontSize={12}
                  domain={[paceTicks[0], paceTicks[paceTicks.length - 1]]}
                  ticks={paceTicks}
                  tickFormatter={clock}
                />
                <Tooltip
                  content={({ active, payload }) => {
                    if (!active || !payload?.length) return null;
                    const p = payload[0].payload as (typeof pace)[number];
                    return (
                      <div className={tooltipBox}>
                        <div className="font-semibold">{p.name ?? config.singular}</div>
                        <div>{day(p.time)}</div>
                        <div>
                          {formatPace(p.pace, 1)} · {p.miles.toFixed(2)} mi
                        </div>
                      </div>
                    );
                  }}
                />
                <Line type="linear" dataKey="pace" stroke={BLUE} strokeWidth={2} dot={{ r: 3, fill: BLUE, strokeWidth: 0 }} isAnimationActive={false} />
              </LineChart>
            </ResponsiveContainer>
          )}
        </section>
      )}
    </div>
  );
}

function Row({ label, value, children }: { label: string; value: string; children?: ReactNode }) {
  return (
    <li className="py-2">
      <div className="flex items-baseline justify-between gap-3">
        <span className="text-gray-300">{label}</span>
        <span className="font-semibold text-white shrink-0">{value}</span>
      </div>
      {children && <div className="text-sm text-gray-400">{children}</div>}
    </li>
  );
}

function WeeklyMileage({ config, weeks }: { config: RouteConfig; weeks: ReturnType<typeof weeklyMiles> }) {
  const { activities, refreshActivities } = useAuth();
  const activity = activities.find((a) => a.slug === config.slug);
  const goal = weeklyGoal(activity?.settings);
  const [editing, setEditing] = useState(false);
  const [draft, setDraft] = useState("");
  const [saving, setSaving] = useState(false);

  const thisWeek = weeks[weeks.length - 1]?.miles ?? 0;
  const percent = goal ? Math.min(100, Math.round((thisWeek / goal) * 100)) : 0;
  const data = weeks.map((w) => ({ label: format(w.start, "MMM d"), miles: Math.round(w.miles * 10) / 10, count: w.count }));

  const save = async (event: FormEvent) => {
    event.preventDefault();
    if (!activity) return;
    const miles = draft.trim() === "" ? null : Number(draft);
    if (miles !== null && !(Number.isFinite(miles) && miles > 0 && miles <= 500)) {
      toast.error("Enter a weekly goal above 0 (up to 500 miles), or leave it empty for none.");
      return;
    }
    setSaving(true);
    try {
      await updateActivity(activity.id, { settings: { weekly_goal_miles: miles } });
      await refreshActivities();
      setEditing(false);
      toast.success(miles === null ? "Weekly goal removed." : `Weekly goal set to ${miles} mi.`);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Couldn't save the goal.");
    } finally {
      setSaving(false);
    }
  };

  return (
    <section className={card} aria-label="Weekly mileage">
      <h2 className="text-lg font-semibold text-white mb-1">Weekly mileage</h2>
      <p className="text-sm text-gray-300">
        This week: <span className="font-semibold text-white">{thisWeek.toFixed(1)} mi</span>
        {goal ? ` of ${goal} mi` : ""}
      </p>
      {goal && (
        <div
          className="h-1.5 rounded-full bg-slate-700 mt-2 overflow-hidden"
          role="progressbar"
          aria-label="Weekly mileage goal progress"
          aria-valuemin={0}
          aria-valuemax={100}
          aria-valuenow={percent}
        >
          <div className="h-full rounded-full" style={{ width: `${percent}%`, backgroundColor: BLUE }} />
        </div>
      )}
      <div className="mt-3">
        <ResponsiveContainer width="100%" height={200}>
          <BarChart data={data} margin={{ top: 10, right: 10, bottom: 0, left: -20 }}>
            <CartesianGrid stroke="#334155" strokeDasharray="3 3" vertical={false} />
            <XAxis dataKey="label" stroke={AXIS} fontSize={12} tickMargin={6} minTickGap={20} />
            <YAxis stroke={AXIS} fontSize={12} domain={[0, (max: number) => Math.ceil(Math.max(max, goal ?? 0, 1))]} />
            <Tooltip
              cursor={{ fill: "#ffffff", fillOpacity: 0.06 }}
              content={({ active, payload, label }) =>
                active && payload?.length ? (
                  <div className={tooltipBox}>
                    <div className="font-semibold">Week of {label}</div>
                    <div>
                      {payload[0].payload.miles} mi · {payload[0].payload.count} {payload[0].payload.count === 1 ? config.singular.toLowerCase() : config.plural.toLowerCase()}
                    </div>
                  </div>
                ) : null
              }
            />
            {goal && <ReferenceLine y={goal} stroke="#e2e8f0" strokeDasharray="4 4" label={{ value: `Goal ${goal}`, position: "insideTopRight", fill: "#e2e8f0", fontSize: 11 }} />}
            <Bar dataKey="miles" fill={BLUE} maxBarSize={28} radius={[3, 3, 0, 0]} isAnimationActive={false} />
          </BarChart>
        </ResponsiveContainer>
      </div>
      {editing ? (
        <form onSubmit={save} className="flex flex-wrap items-center gap-2 mt-3">
          <label htmlFor={`goal-${config.slug}`} className="text-sm text-gray-300">
            Weekly goal (miles)
          </label>
          <input
            id={`goal-${config.slug}`}
            type="number"
            step="any"
            inputMode="decimal"
            value={draft}
            onChange={(e) => setDraft(e.target.value)}
            placeholder="none"
            className="w-24 bg-slate-900 border border-slate-600 rounded px-2 py-1 text-white"
            autoFocus
          />
          <button type="submit" disabled={saving} className="bg-blue-600 hover:bg-blue-500 disabled:opacity-50 text-white text-sm px-3 py-1 rounded">
            Save
          </button>
          <button type="button" onClick={() => setEditing(false)} className="text-sm text-gray-300 hover:text-white px-2 py-1">
            Cancel
          </button>
        </form>
      ) : (
        activity && (
          <button
            type="button"
            onClick={() => {
              setDraft(goal ? String(goal) : "");
              setEditing(true);
            }}
            className="text-sm text-blue-400 hover:underline mt-3"
          >
            {goal ? "Change weekly goal" : "Set a weekly goal"}
          </button>
        )
      )}
    </section>
  );
}
