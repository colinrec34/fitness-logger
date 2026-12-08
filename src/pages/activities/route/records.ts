// Totals, records and chart series for runs and hikes, from the whole-activity
// numbers the ingest stores (there are no splits). Pure; see records.test.ts.
import { metersToMiles } from "../../../lib/format";
import { addDays, dayKey, weekStart } from "../../../lib/trends";
import { metersToFeet } from "../../../lib/units";
import type { RouteLogData } from "./types";

interface RouteLog {
  id: string;
  datetime: string;
  data: RouteLogData | null;
}

export interface RouteTotals {
  count: number;
  miles: number;
  feet: number; // elevation gain
  seconds: number; // moving time
}

export interface RouteRecord {
  id: string;
  date: string;
  name?: string;
  value: number;
}

export interface PeriodRecord {
  start: string; // first day, "YYYY-MM-DD" (a Monday for weeks)
  miles: number;
  count: number;
}

export interface PaceRecord {
  key: string;
  label: string; // "5 km"
  record: RouteRecord | null; // value: seconds per mile
}

export interface RouteRecords {
  allTime: RouteTotals;
  thisYear: RouteTotals;
  longest: RouteRecord | null; // miles
  mostClimb: RouteRecord | null; // feet
  // Best whole-outing average pace among outings at least this long. Not a
  // split time: a 10 km run counts for "5 km" at its overall pace.
  fastest: PaceRecord[];
  biggestWeek: PeriodRecord | null;
  biggestMonth: PeriodRecord | null;
  averageHeartRate: number | null; // mean of the outings that recorded one
}

const MILE = 1609.34;
export const PACE_DISTANCES = [
  { key: "mile", label: "1 mile", meters: MILE },
  { key: "5k", label: "5 km", meters: 5000 },
  { key: "10k", label: "10 km", meters: 10000 },
  { key: "half", label: "Half marathon", meters: 21097.5 },
];
// GPS distance wobbles: a 5 km race that measured 4.96 km still counts.
const TOLERANCE = 0.99;

const moving = (d: RouteLogData | null) => d?.moving_time || d?.elapsed_time || 0;
const meters = (d: RouteLogData | null) => d?.distance ?? 0;
const oldestFirst = (logs: RouteLog[]) => [...logs].sort((a, b) => a.datetime.localeCompare(b.datetime));

// Seconds per mile, or null without both a distance and a time.
export function paceOf(data: RouteLogData | null): number | null {
  const m = meters(data);
  const s = moving(data);
  return m > 0 && s > 0 ? s / metersToMiles(m) : null;
}

function totals(logs: RouteLog[]): RouteTotals {
  const t = { count: logs.length, miles: 0, feet: 0, seconds: 0 };
  for (const { data } of logs) {
    t.miles += metersToMiles(meters(data));
    t.feet += metersToFeet(data?.total_elevation_gain ?? 0);
    t.seconds += moving(data);
  }
  return t;
}

// The log with the best positive value; the earliest wins a tie.
function best(logs: RouteLog[], value: (d: RouteLogData | null) => number | null, lowerIsBetter = false): RouteRecord | null {
  let record: RouteRecord | null = null;
  for (const log of oldestFirst(logs)) {
    const v = value(log.data);
    if (v === null || !(v > 0)) continue;
    if (!record || (lowerIsBetter ? v < record.value : v > record.value)) record = { id: log.id, date: log.datetime, name: log.data?.name, value: v };
  }
  return record;
}

function biggest(logs: RouteLog[], startOf: (d: Date) => Date): PeriodRecord | null {
  const periods = new Map<string, PeriodRecord>();
  for (const log of oldestFirst(logs)) {
    const start = dayKey(startOf(new Date(log.datetime)));
    const p = periods.get(start) ?? { start, miles: 0, count: 0 };
    p.miles += metersToMiles(meters(log.data));
    p.count++;
    periods.set(start, p);
  }
  let record: PeriodRecord | null = null;
  for (const p of periods.values()) if (p.miles > (record?.miles ?? 0)) record = p;
  return record;
}

export function routeRecords(logs: RouteLog[], now: Date = new Date()): RouteRecords {
  const year = now.getFullYear();
  const rates = logs.map((l) => l.data?.average_heartrate).filter((n): n is number => typeof n === "number" && n > 0);
  return {
    allTime: totals(logs),
    thisYear: totals(logs.filter((l) => new Date(l.datetime).getFullYear() === year)),
    longest: best(logs, (d) => metersToMiles(meters(d))),
    mostClimb: best(logs, (d) => metersToFeet(d?.total_elevation_gain ?? 0)),
    fastest: PACE_DISTANCES.map((dist) => ({
      key: dist.key,
      label: dist.label,
      record: best(
        logs.filter((l) => meters(l.data) >= dist.meters * TOLERANCE),
        paceOf,
        true
      ),
    })),
    biggestWeek: biggest(logs, weekStart),
    biggestMonth: biggest(logs, (d) => new Date(d.getFullYear(), d.getMonth(), 1)),
    averageHeartRate: rates.length ? Math.round(rates.reduce((a, b) => a + b, 0) / rates.length) : null,
  };
}

export interface WeekMiles {
  start: Date; // Monday
  miles: number;
  count: number;
}

// Miles in each of the last `n` weeks (Monday start, local time), oldest
// first and ending with the current week; empty weeks included.
export function weeklyMiles(logs: RouteLog[], today: Date, n: number): WeekMiles[] {
  const current = weekStart(today);
  const weeks: WeekMiles[] = Array.from({ length: n }, (_, i) => ({ start: addDays(current, -7 * (n - 1 - i)), miles: 0, count: 0 }));
  const index = new Map(weeks.map((w) => [dayKey(w.start), w]));
  for (const log of logs) {
    const week = index.get(dayKey(weekStart(new Date(log.datetime))));
    if (!week) continue;
    week.miles += metersToMiles(meters(log.data));
    week.count++;
  }
  return weeks;
}

export interface PacePoint {
  id: string;
  time: number;
  pace: number; // seconds per mile
  miles: number;
  name?: string;
}

// Average pace of each outing of at least a mile, oldest first.
export function paceSeries(logs: RouteLog[]): PacePoint[] {
  return oldestFirst(logs).flatMap((log) => {
    const pace = paceOf(log.data);
    return pace !== null && meters(log.data) >= MILE * TOLERANCE
      ? [{ id: log.id, time: Date.parse(log.datetime), pace, miles: metersToMiles(meters(log.data)), name: log.data?.name }]
      : [];
  });
}

// The weekly mileage goal stored on the activity, or null when unset.
export function weeklyGoal(settings: Record<string, unknown> | null | undefined): number | null {
  const goal = Number(settings?.weekly_goal_miles);
  return Number.isFinite(goal) && goal > 0 ? goal : null;
}
