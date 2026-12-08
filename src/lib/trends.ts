// Pure helpers behind the Trends page and the weight trend line. Days are
// the browser's local calendar days, as "YYYY-MM-DD" keys.
import type { AdherenceDay } from "../api/schedule";

export interface TimelineEntry {
  slug: string;
  datetime: string;
  meters?: number;
  seconds?: number;
}

const pad = (n: number) => String(n).padStart(2, "0");
export const dayKey = (d: Date) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;

const startOfDay = (d: Date) => new Date(d.getFullYear(), d.getMonth(), d.getDate());
export const addDays = (d: Date, n: number) => new Date(d.getFullYear(), d.getMonth(), d.getDate() + n);
// Monday of the week containing d.
export const weekStart = (d: Date) => addDays(d, -((d.getDay() + 6) % 7));

// Where the Trends window begins: the Monday `weeks - 1` weeks before this one.
export const windowStart = (today: Date, weeks: number) => addDays(weekStart(today), -7 * (weeks - 1));

// ── calendar heatmap ─────────────────────────────────────────────────────────
export interface HeatCell {
  date: string;
  day: Date;
  count: number;
  slugs: string[]; // distinct activities logged that day
  future: boolean;
}

// `weeks` columns of Monday-to-Sunday cells ending with the current week.
export function heatmapWeeks(entries: TimelineEntry[], today: Date, weeks: number): HeatCell[][] {
  const byDay = new Map<string, string[]>();
  for (const e of entries) {
    const key = dayKey(new Date(e.datetime));
    byDay.set(key, [...(byDay.get(key) ?? []), e.slug]);
  }
  const first = windowStart(today, weeks);
  const todayStart = startOfDay(today).getTime();
  return Array.from({ length: weeks }, (_, w) =>
    Array.from({ length: 7 }, (_, d) => {
      const day = addDays(first, w * 7 + d);
      const slugs = byDay.get(dayKey(day)) ?? [];
      return { date: dayKey(day), day, count: slugs.length, slugs: [...new Set(slugs)], future: day.getTime() > todayStart };
    })
  );
}

// Colour step for a day's session count: 0 (none) to 3 (three or more).
export const heatLevel = (count: number) => Math.min(3, Math.max(0, count));

// ── volume ───────────────────────────────────────────────────────────────────
export type Period = "week" | "month";

export interface VolumeBucket {
  start: Date;
  total: number;
  counts: Record<string, number>; // amount per slug
}

// What a bar measures: how many sessions, their hours, or their miles.
export type VolumeMetric = "sessions" | "hours" | "miles";
const amount: Record<VolumeMetric, (e: TimelineEntry) => number> = {
  sessions: () => 1,
  hours: (e) => (e.seconds ?? 0) / 3600,
  miles: (e) => (e.meters ?? 0) / 1609.34,
};

// Sessions (or hours, or miles) per activity for each of the last `n` weeks
// or months, oldest first, including empty ones. An entry without the
// measured amount adds nothing.
export function volumeBuckets(entries: TimelineEntry[], period: Period, today: Date, n: number, metric: VolumeMetric = "sessions"): VolumeBucket[] {
  const startOf = (d: Date) => (period === "week" ? weekStart(d) : new Date(d.getFullYear(), d.getMonth(), 1));
  const current = startOf(today);
  const buckets: VolumeBucket[] = Array.from({ length: n }, (_, i) => {
    const back = n - 1 - i;
    const start = period === "week" ? addDays(current, -7 * back) : new Date(current.getFullYear(), current.getMonth() - back, 1);
    return { start, total: 0, counts: {} };
  });
  const index = new Map(buckets.map((b) => [dayKey(b.start), b]));
  for (const e of entries) {
    const bucket = index.get(dayKey(startOf(new Date(e.datetime))));
    if (!bucket) continue;
    const value = amount[metric](e);
    if (value <= 0) continue;
    bucket.total += value;
    bucket.counts[e.slug] = (bucket.counts[e.slug] ?? 0) + value;
  }
  return buckets;
}

// ── schedule adherence ───────────────────────────────────────────────────────
export interface AdherenceWeek {
  start: string; // Monday, "YYYY-MM-DD"
  planned: number; // workout days that were due
  done: number; // of those, days a workout was logged
  bonus: number; // workouts on rest days
  percent: number;
}

const mondayOf = (date: string) => {
  const [y, m, d] = date.split("-").map(Number);
  return dayKey(weekStart(new Date(y, m - 1, d)));
};

// Per-week share of planned workout days that were kept. Weeks with nothing
// due yet (before the first plan, all rest, or only upcoming days) are left out.
export function weeklyAdherence(days: AdherenceDay[]): AdherenceWeek[] {
  const weeks = new Map<string, AdherenceWeek>();
  for (const day of days) {
    const start = mondayOf(day.date);
    const week = weeks.get(start) ?? { start, planned: 0, done: 0, bonus: 0, percent: 0 };
    if (day.status === "met" || day.status === "swapped") {
      week.planned++;
      week.done++;
    } else if (day.status === "missed") week.planned++;
    else if (day.status === "bonus") week.bonus++;
    weeks.set(start, week);
  }
  return [...weeks.values()]
    .filter((w) => w.planned > 0)
    .map((w) => ({ ...w, percent: Math.round((w.done / w.planned) * 100) }))
    .sort((a, b) => a.start.localeCompare(b.start));
}

// ── moving average ───────────────────────────────────────────────────────────
// For each point, the mean of all points in the `days` days up to and
// including it (a trailing window by time, so gaps in logging don't matter).
// Points must be sorted oldest first; `time` is epoch milliseconds.
export function movingAverage<T extends { time: number; value: number }>(points: T[], days = 7): (T & { average: number })[] {
  const span = days * 86400000;
  let from = 0;
  let sum = 0;
  return points.map((p, i) => {
    sum += p.value;
    while (points[from].time <= p.time - span) sum -= points[from++].value;
    return { ...p, average: Math.round((sum / (i - from + 1)) * 10) / 10 };
  });
}
