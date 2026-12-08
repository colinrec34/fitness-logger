// Totals and records for runs and hikes, from the whole-activity numbers the
// ingest stores (no splits). Pure; see records.test.ts.
import { metersToMiles } from "../../../lib/format";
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

export interface RouteRecords {
  allTime: RouteTotals;
  thisYear: RouteTotals;
  longest: RouteRecord | null; // miles
  mostClimb: RouteRecord | null; // feet
}

const moving = (d: RouteLogData) => d.moving_time || d.elapsed_time || 0;

function totals(logs: RouteLog[]): RouteTotals {
  const t = { count: logs.length, miles: 0, feet: 0, seconds: 0 };
  for (const { data } of logs) {
    t.miles += metersToMiles(data?.distance ?? 0);
    t.feet += metersToFeet(data?.total_elevation_gain ?? 0);
    t.seconds += moving(data ?? {});
  }
  return t;
}

// The log with the largest positive value; the earliest wins a tie.
function best(logs: RouteLog[], value: (d: RouteLogData) => number): RouteRecord | null {
  let record: RouteRecord | null = null;
  for (const log of [...logs].sort((a, b) => a.datetime.localeCompare(b.datetime))) {
    const v = value(log.data ?? {});
    if (v > (record?.value ?? 0)) record = { id: log.id, date: log.datetime, name: log.data?.name, value: v };
  }
  return record;
}

export function routeRecords(logs: RouteLog[], now: Date = new Date()): RouteRecords {
  const year = now.getFullYear();
  return {
    allTime: totals(logs),
    thisYear: totals(logs.filter((l) => new Date(l.datetime).getFullYear() === year)),
    longest: best(logs, (d) => metersToMiles(d.distance ?? 0)),
    mostClimb: best(logs, (d) => metersToFeet(d.total_elevation_gain ?? 0)),
  };
}
