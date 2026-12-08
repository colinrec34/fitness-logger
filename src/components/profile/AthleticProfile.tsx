// The dashboard's right-hand column: stats and records per activity the user
// has (weight, runs, hikes, lifts, other sessions) plus the year at a glance.
import { useMemo, useState } from "react";
import type { FormEvent, ReactNode } from "react";
import { Link } from "react-router-dom";
import { useQuery } from "@tanstack/react-query";
import { format } from "date-fns";

import { countsAsWorkout, saveLog } from "../../api/client";
import type { Activity } from "../../api/client";
import { keys, useInvalidateLogs, useLogs, useSlimLogs, useTimeline } from "../../api/hooks";
import { getAdherence } from "../../api/schedule";
import type { Adherence } from "../../api/schedule";
import { useAuth } from "../../context/AuthContext";
import { formatPace } from "../../lib/format";
import { errorMessage, toast } from "../../lib/toast";
import { heatmapWeeks, windowStart } from "../../lib/trends";

import { liftHistory, liftRecords, unitFor } from "../../pages/activities/lifting/lifts";
import { useLifts } from "../../pages/activities/lifting/useLifts";
import type { LiftingLogData } from "../../pages/activities/lifting/types";
import { routeRecords, weeklyGoal, weeklyMiles } from "../../pages/activities/route/records";
import { routeConfigs } from "../../pages/activities/route/types";
import type { RouteConfig, RouteLogData } from "../../pages/activities/route/types";
import { sessionConfigs } from "../../pages/activities/session/config";
import type { SessionConfig, SessionData } from "../../pages/activities/session/config";
import { weightSummary, weightTrend } from "../../pages/activities/weight/stats";
import WeightChart from "../../pages/activities/weight/WeightChart";
import type { WeightLogData } from "../../pages/activities/weight/types";

const WEEKS = 53; // same window as the Trends page, so the request is shared

function Panel({ title, href, linkText = "Details", children }: { title: string; href: string; linkText?: string; children: ReactNode }) {
  return (
    <section className="bg-slate-800 rounded-lg p-5 shadow-lg text-white" aria-label={title}>
      <div className="flex items-baseline justify-between gap-2 mb-3">
        <h3 className="text-lg font-bold">{title}</h3>
        <Link to={href} className="text-sm text-blue-400 hover:underline shrink-0">
          {linkText} →
        </Link>
      </div>
      {children}
    </section>
  );
}

function Stat({ label, value, hint }: { label: string; value: ReactNode; hint?: ReactNode }) {
  return (
    <div className="bg-slate-900 rounded px-3 py-2 min-w-0">
      <div className="text-xs text-gray-400">{label}</div>
      <div className="font-semibold truncate">{value}</div>
      {hint && <div className="text-xs text-gray-400 truncate">{hint}</div>}
    </div>
  );
}

const Stats = ({ children }: { children: ReactNode }) => <div className="grid grid-cols-2 sm:grid-cols-3 gap-2">{children}</div>;
const Note = ({ children, error }: { children: ReactNode; error?: boolean }) => (
  <p className={`italic ${error ? "text-red-400" : "text-gray-400"}`}>{children}</p>
);
const day = (iso: string) => format(new Date(iso), "MMM d, yyyy");
const whole = (n: number) => Math.round(n).toLocaleString();

function YearPanel({ activities }: { activities: Activity[] }) {
  const today = useMemo(() => new Date(), []);
  const from = useMemo(() => windowStart(today, WEEKS), [today]);
  const timeline = useTimeline(from);
  const adherence = useQuery<Adherence>({ queryKey: keys.adherence, queryFn: () => getAdherence() });

  const stats = useMemo(() => {
    const slugs = new Set(activities.filter(countsAsWorkout).map((a) => a.slug));
    const entries = (timeline.data ?? []).filter((e) => slugs.has(e.slug));
    const cells = heatmapWeeks(entries, today, WEEKS).flat();
    return { workouts: entries.length, activeDays: cells.filter((c) => c.count > 0).length, perWeek: entries.length / WEEKS };
  }, [timeline.data, activities, today]);

  return (
    <Panel title="📊 Past year" href="/trends" linkText="Trends">
      {timeline.isPending ? (
        <Note>Loading...</Note>
      ) : timeline.isError ? (
        <Note error>Couldn't load your history.</Note>
      ) : (
        <Stats>
          <Stat label="Workouts" value={stats.workouts} hint={`${stats.perWeek.toFixed(1)} per week`} />
          <Stat label="Active days" value={stats.activeDays} />
          <Stat
            label="Streak"
            value={adherence.data?.today ? adherence.data.currentStreak : "—"}
            hint={adherence.data?.today ? `best ${adherence.data.bestStreak}` : "no schedule set"}
          />
        </Stats>
      )}
    </Panel>
  );
}

const signed = (n: number | null) => (n === null ? "—" : `${n > 0 ? "+" : ""}${n} lbs`);

// Log a weigh-in for right now without leaving the dashboard.
function QuickWeight({ activityId }: { activityId: string }) {
  const invalidateLogs = useInvalidateLogs();
  const [value, setValue] = useState("");
  const [saving, setSaving] = useState(false);

  const save = async (event: FormEvent) => {
    event.preventDefault();
    const weight = Number(value);
    if (value.trim() === "" || !Number.isFinite(weight) || weight <= 0 || weight > 1500) {
      toast.error("Enter your weight in pounds.");
      return;
    }
    setSaving(true);
    try {
      await saveLog(activityId, { datetime: new Date().toISOString(), data: { weight } });
      await invalidateLogs();
      setValue("");
      toast.success(`Logged ${weight} lbs.`);
    } catch (err) {
      toast.error(errorMessage(err, "Failed to save the weight."));
    } finally {
      setSaving(false);
    }
  };

  return (
    <form onSubmit={save} className="flex items-center gap-2 mb-4">
      <label htmlFor="quick-weight" className="text-sm text-gray-300 shrink-0">
        Weigh-in now
      </label>
      <input
        id="quick-weight"
        type="number"
        step="any"
        inputMode="decimal"
        value={value}
        onChange={(e) => setValue(e.target.value)}
        placeholder="lbs"
        className="min-w-0 flex-1 max-w-32 bg-slate-900 border border-slate-600 rounded px-2 py-1.5 text-white"
      />
      <button type="submit" disabled={saving} className="bg-blue-600 hover:bg-blue-500 disabled:opacity-50 text-white text-sm px-3 py-1.5 rounded">
        {saving ? "Saving..." : "Save"}
      </button>
    </form>
  );
}

function WeightPanel({ activity }: { activity: Activity }) {
  const logs = useLogs<WeightLogData>(activity.id);
  const trend = useMemo(() => weightTrend((logs.data ?? []).map((l) => ({ datetime: l.datetime, weight: l.data.weight }))), [logs.data]);
  const summary = weightSummary(trend);

  return (
    <Panel title="⚖️ Body weight" href="/weight" linkText="History">
      <QuickWeight activityId={activity.id} />
      {logs.isPending ? (
        <Note>Loading...</Note>
      ) : logs.isError ? (
        <Note error>Couldn't load your weight.</Note>
      ) : !summary ? (
        <Note>No weigh-ins yet.</Note>
      ) : (
        <>
          <Stats>
            <Stat label="Latest" value={`${summary.current} lbs`} hint={day(summary.currentDate)} />
            <Stat label="7-day average" value={`${summary.average} lbs`} />
            <Stat label="30-day change" value={signed(summary.change30)} hint={summary.change90 === null ? undefined : `${signed(summary.change90)} in 90 days`} />
          </Stats>
          <div className="mt-4">
            <WeightChart trend={trend} initialRange="6m" heightClass="h-56" />
          </div>
        </>
      )}
    </Panel>
  );
}

function RoutePanel({ activity, config }: { activity: Activity; config: RouteConfig }) {
  const logs = useSlimLogs<RouteLogData>(activity.id);
  const records = useMemo(() => routeRecords(logs.data ?? []), [logs.data]);
  const thisWeek = useMemo(() => weeklyMiles(logs.data ?? [], new Date(), 1)[0].miles, [logs.data]);
  const goal = weeklyGoal(activity.settings);
  // The longest distance with a pace record: the most telling one to show.
  const pace = config.pace ? [...records.fastest].reverse().find((f) => f.record) : undefined;
  const noun = config.plural.toLowerCase();
  const counted = (n: number) => `${n} ${n === 1 ? config.singular.toLowerCase() : noun}`;

  return (
    <Panel title={`${config.emoji} ${activity.display_name}`} href={`/${config.slug}`}>
      {logs.isPending ? (
        <Note>Loading...</Note>
      ) : logs.isError ? (
        <Note error>Couldn't load your {noun}.</Note>
      ) : records.allTime.count === 0 ? (
        <Note>No {noun} recorded yet.</Note>
      ) : (
        <Stats>
          <Stat label="This week" value={`${thisWeek.toFixed(1)} mi`} hint={goal ? `of ${goal} mi goal` : "no goal set"} />
          <Stat label="This year" value={`${records.thisYear.miles.toFixed(1)} mi`} hint={counted(records.thisYear.count)} />
          <Stat label="All time" value={`${whole(records.allTime.miles)} mi`} hint={counted(records.allTime.count)} />
          <Stat label="Total climb" value={`${whole(records.allTime.feet)} ft`} hint={`${whole(records.thisYear.feet)} ft this year`} />
          {records.longest && <Stat label={`Longest ${config.singular.toLowerCase()}`} value={`${records.longest.value.toFixed(2)} mi`} hint={day(records.longest.date)} />}
          {records.mostClimb && <Stat label="Most climb" value={`${whole(records.mostClimb.value)} ft`} hint={day(records.mostClimb.date)} />}
          {records.biggestWeek && <Stat label="Biggest week" value={`${records.biggestWeek.miles.toFixed(1)} mi`} />}
          {pace?.record && <Stat label={`Best pace, ${pace.label}+`} value={formatPace(pace.record.value, 1)} hint={day(pace.record.date)} />}
        </Stats>
      )}
    </Panel>
  );
}

function LiftingPanel({ activity }: { activity: Activity }) {
  const logs = useLogs<LiftingLogData>(activity.id);
  const { lifts } = useLifts();
  const rows = useMemo(
    () =>
      lifts.flatMap((def) => {
        const records = liftRecords(liftHistory(logs.data ?? [], def));
        return records.best ? [{ def, best: records.best, estimate: records.bestSecondary }] : [];
      }),
    [lifts, logs.data]
  );

  return (
    <Panel title={`🏋️‍♂️ ${activity.display_name}`} href="/lifting">
      {logs.isPending ? (
        <Note>Loading...</Note>
      ) : logs.isError ? (
        <Note error>Couldn't load your lifting sessions.</Note>
      ) : rows.length === 0 ? (
        <Note>No lifts logged yet.</Note>
      ) : (
        <ul className="space-y-3">
          {rows.map(({ def, best, estimate }) => {
            const unit = unitFor(def.kind);
            const progress = def.goal ? Math.min(100, Math.round((best.value / def.goal) * 100)) : null;
            return (
              <li key={def.key}>
                <div className="flex items-baseline justify-between gap-2">
                  <span className="font-semibold truncate">{def.name}</span>
                  <span className="shrink-0">
                    <span className="font-semibold">
                      {best.value} {unit}
                    </span>
                    {def.kind === "weighted" && estimate && <span className="text-sm text-gray-400"> · est. 1RM {estimate.value}</span>}
                  </span>
                </div>
                {progress !== null && def.goal ? (
                  <>
                    <div
                      className="h-1.5 rounded-full bg-slate-700 mt-1 overflow-hidden"
                      role="progressbar"
                      aria-label={`${def.name} goal progress`}
                      aria-valuemin={0}
                      aria-valuemax={100}
                      aria-valuenow={progress}
                    >
                      <div className="h-full rounded-full bg-[#338ced]" style={{ width: `${progress}%` }} />
                    </div>
                    <div className="text-xs text-gray-400 mt-1">
                      {best.value >= def.goal ? `Goal of ${def.goal} ${unit} reached` : `${progress}% of ${def.goal} ${unit} goal`} · best on {day(best.date)}
                    </div>
                  </>
                ) : (
                  <div className="text-xs text-gray-400 mt-1">Best on {day(best.date)}</div>
                )}
              </li>
            );
          })}
        </ul>
      )}
    </Panel>
  );
}

function SessionPanel({ activity, config }: { activity: Activity; config: SessionConfig }) {
  const logs = useLogs<SessionData>(activity.id);
  return (
    <Panel title={`${config.emoji} ${activity.display_name}`} href={`/${config.slug}`}>
      {logs.isPending ? (
        <Note>Loading...</Note>
      ) : logs.isError ? (
        <Note error>Couldn't load your sessions.</Note>
      ) : logs.data.length === 0 ? (
        <Note>No sessions logged yet.</Note>
      ) : (
        <Stats>
          {config
            .stats(logs.data)
            .slice(0, 3)
            .map((s) => (
              <Stat key={s.label} label={s.label} value={s.value} />
            ))}
        </Stats>
      )}
    </Panel>
  );
}

export default function AthleticProfile() {
  const { activities } = useAuth();
  const active = useMemo(
    () => activities.filter((a) => a.is_active).sort((a, b) => a.placement_row - b.placement_row || a.placement_col - b.placement_col),
    [activities]
  );
  const weight = active.find((a) => a.slug === "weight");

  return (
    <div className="space-y-4">
      {weight && <WeightPanel activity={weight} />}
      <YearPanel activities={activities} />
      {active.map((a) =>
        a.slug === "lifting" ? (
          <LiftingPanel key={a.id} activity={a} />
        ) : routeConfigs[a.slug] ? (
          <RoutePanel key={a.id} activity={a} config={routeConfigs[a.slug]} />
        ) : sessionConfigs[a.slug] ? (
          <SessionPanel key={a.id} activity={a} config={sessionConfigs[a.slug]} />
        ) : null
      )}
    </div>
  );
}
