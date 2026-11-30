import { apiFetch } from "./supabaseClient";

// "rest", "any" workout, or specific activity slugs.
export type PlannedDay = "rest" | "any" | string[];

// ISO weekday key: "1" = Monday ... "7" = Sunday.
export type WeekPlan = Record<string, PlannedDay>;

export interface Schedule {
  effective_from: string;
  timezone: string;
  days: WeekPlan;
}

export interface WorkoutActivity {
  id: string;
  slug: string;
  display_name: string;
  is_active: boolean;
}

export type DayStatus =
  | "met"
  | "swapped"
  | "bonus"
  | "rest"
  | "pending"
  | "missed"
  | "upcoming"
  | "unscheduled";

export interface AdherenceDay {
  date: string;
  weekday: number;
  planned: PlannedDay | null;
  done: string[];
  status: DayStatus;
}

export interface Adherence {
  timezone: string | null;
  today: string | null;
  days: AdherenceDay[];
  currentStreak: number;
  bestStreak: number;
}

export const WEEKDAYS = [
  { key: "1", short: "Mon", long: "Monday" },
  { key: "2", short: "Tue", long: "Tuesday" },
  { key: "3", short: "Wed", long: "Wednesday" },
  { key: "4", short: "Thu", long: "Thursday" },
  { key: "5", short: "Fri", long: "Friday" },
  { key: "6", short: "Sat", long: "Saturday" },
  { key: "7", short: "Sun", long: "Sunday" },
] as const;

export function getSchedule(): Promise<{
  schedule: Schedule | null;
  workout_activities: WorkoutActivity[];
}> {
  return apiFetch("/schedule");
}

export function saveSchedule(timezone: string, days: WeekPlan): Promise<{ schedule: Schedule }> {
  return apiFetch("/schedule", {
    method: "PUT",
    body: JSON.stringify({ timezone, days }),
  });
}

export function getAdherence(from?: string, to?: string): Promise<Adherence> {
  const params = new URLSearchParams();
  if (from) params.set("from", from);
  if (to) params.set("to", to);
  const qs = params.toString();
  return apiFetch(`/schedule/adherence${qs ? `?${qs}` : ""}`);
}

export function browserTimezone(): string {
  return Intl.DateTimeFormat().resolvedOptions().timeZone || "UTC";
}

// Intl.supportedValuesOf isn't in the ES2020 lib typings; fall back to just
// the browser's zone (plus the saved one) where it's unavailable.
export function timezoneOptions(...extra: string[]): string[] {
  const intl = Intl as unknown as { supportedValuesOf?: (key: string) => string[] };
  const zones = intl.supportedValuesOf?.("timeZone") ?? [];
  return [...new Set([...extra.filter(Boolean), browserTimezone(), ...zones])].sort();
}
