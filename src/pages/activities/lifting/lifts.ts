// Pure lifting logic: the configurable lift list, reading/writing a lift's
// sets in a log, the entry-form model, and per-lift history, PRs and
// estimated one-rep maxes. No React here (see lifts.test.ts).
import type { LiftingLogData, LiftSection, SetEntry } from "./types";

export type LiftKind = "weighted" | "bodyweight";

// One lift the user tracks. The list lives in the lifting activity's
// `settings.lifts`; `key` is the property the lift is stored under in each
// log's data, so it never changes once logs exist.
export interface LiftDef {
  key: string;
  name: string;
  kind: LiftKind;
  goal?: number; // lbs for weighted lifts, reps per session for bodyweight
}

export const DEFAULT_LIFTS: LiftDef[] = [
  { key: "squat", name: "Back Squat", kind: "weighted", goal: 300 },
  { key: "bench", name: "Bench Press", kind: "weighted", goal: 225 },
  { key: "deadlift", name: "Deadlift", kind: "weighted", goal: 350 },
  { key: "pullups", name: "Pull-ups", kind: "bodyweight", goal: 100 },
  { key: "overhead", name: "Overhead Press", kind: "weighted", goal: 185 },
  { key: "clean", name: "Power Clean", kind: "weighted", goal: 185 },
];

export const MAX_LIFTS = 20;
export const MAX_LIFT_NAME = 40;
const RESERVED_KEYS = new Set(["notes"]);
// Old rows may hold a lift under another key.
const LEGACY_KEYS: Record<string, string> = { clean: "power" };

function isLiftDef(value: unknown): value is LiftDef {
  const v = value as LiftDef | null;
  return (
    !!v &&
    typeof v === "object" &&
    typeof v.key === "string" &&
    !!v.key &&
    !RESERVED_KEYS.has(v.key) &&
    typeof v.name === "string" &&
    !!v.name.trim() &&
    (v.kind === "weighted" || v.kind === "bodyweight")
  );
}

// The user's lift list, or the defaults when none (or nothing usable) is saved.
export function liftsFromSettings(settings: Record<string, unknown> | null | undefined): LiftDef[] {
  const raw = settings?.lifts;
  if (!Array.isArray(raw)) return DEFAULT_LIFTS;
  const seen = new Set<string>();
  const lifts: LiftDef[] = [];
  for (const item of raw) {
    if (!isLiftDef(item) || seen.has(item.key)) continue;
    seen.add(item.key);
    const goal = typeof item.goal === "number" && item.goal > 0 ? item.goal : undefined;
    lifts.push({ key: item.key, name: item.name.trim(), kind: item.kind, ...(goal !== undefined && { goal }) });
  }
  return lifts.length ? lifts : DEFAULT_LIFTS;
}

// A storage key for a new custom lift. Prefixed so it can never collide with
// a built-in key or a non-lift field of the log.
export function newLiftKey(name: string, existingKeys: string[]): string {
  const base = `x_${name.toLowerCase().replace(/[^a-z0-9]+/g, "_").replace(/^_+|_+$/g, "") || "lift"}`;
  let key = base;
  for (let n = 2; existingKeys.includes(key); n++) key = `${base}_${n}`;
  return key;
}

// ── reading a lift out of a log ──────────────────────────────────────────────
const count = (n: unknown) => (typeof n === "number" && n > 0 ? n : 0);
const repeats = (s: SetEntry) => (typeof s.sets === "number" && s.sets >= 1 ? s.sets : 1);

function cleanRows(rows: unknown): SetEntry[] {
  if (!Array.isArray(rows)) return [];
  return rows
    .filter((r) => r && typeof r === "object")
    .map((r: SetEntry) => ({ reps: count(r.reps), weight: count(r.weight), sets: repeats(r) }));
}

// Merge neighbouring identical rows (pull-ups used to be stored one row per set).
function compress(rows: SetEntry[]): SetEntry[] {
  const out: SetEntry[] = [];
  for (const row of rows) {
    const prev = out[out.length - 1];
    if (prev && prev.reps === row.reps && prev.weight === row.weight) prev.sets = repeats(prev) + repeats(row);
    else out.push({ ...row });
  }
  return out;
}

function hasWork(section: LiftSection, kind: LiftKind): boolean {
  return section.work.some((s) => (kind === "weighted" ? count(s.weight) > 0 && s.reps > 0 : s.reps > 0));
}

// The sets logged for a lift in one session, or null if it wasn't done
// (absent, or present with nothing but zeros).
export function liftSection(data: LiftingLogData | null | undefined, def: LiftDef): LiftSection | null {
  const raw = data?.[def.key] ?? (LEGACY_KEYS[def.key] ? data?.[LEGACY_KEYS[def.key]] : undefined);
  if (!raw || typeof raw === "string") return null;
  const section: LiftSection = Array.isArray(raw)
    ? { warmup: [], work: compress(cleanRows(raw)) }
    : { warmup: cleanRows(raw.warmup), work: cleanRows(raw.work) };
  return hasWork(section, def.kind) ? section : null;
}

// ── numbers ──────────────────────────────────────────────────────────────────
// Epley estimate of a one-rep max. Only meaningful for low-rep sets, so sets
// above 12 reps are ignored.
export function estimateOneRepMax(weight: number, reps: number): number | null {
  if (weight <= 0 || reps < 1 || reps > 12) return null;
  return reps === 1 ? weight : Math.round(weight * (1 + reps / 30));
}

export interface LiftSessionStats {
  // Weighted: heaviest working weight. Bodyweight: total working reps.
  value: number;
  // Weighted: best estimated 1RM. Bodyweight: most reps in a single set.
  secondary: number | null;
}

export function sessionStats(section: LiftSection, kind: LiftKind): LiftSessionStats {
  if (kind === "bodyweight") {
    return {
      value: section.work.reduce((sum, s) => sum + s.reps * repeats(s), 0),
      secondary: Math.max(0, ...section.work.map((s) => s.reps)) || null,
    };
  }
  const done = section.work.filter((s) => s.reps > 0 && count(s.weight) > 0);
  const estimates = done.map((s) => estimateOneRepMax(count(s.weight), s.reps)).filter((n): n is number => n !== null);
  return {
    value: Math.max(0, ...done.map((s) => count(s.weight))),
    secondary: estimates.length ? Math.max(...estimates) : null,
  };
}

export interface LiftHistoryPoint extends LiftSessionStats {
  date: string;
  section: LiftSection;
}

interface DatedLog {
  id: string;
  datetime: string;
  data: LiftingLogData;
}

// Every session that included the lift, oldest first.
export function liftHistory(logs: DatedLog[], def: LiftDef): LiftHistoryPoint[] {
  const points: LiftHistoryPoint[] = [];
  for (const log of logs) {
    const section = liftSection(log.data, def);
    if (section) points.push({ date: log.datetime, section, ...sessionStats(section, def.kind) });
  }
  return points.sort((a, b) => a.date.localeCompare(b.date));
}

export interface LiftRecords {
  best: { value: number; date: string } | null;
  bestSecondary: { value: number; date: string } | null;
}

// Personal records: the earliest session that reached each best.
export function liftRecords(history: LiftHistoryPoint[]): LiftRecords {
  const records: LiftRecords = { best: null, bestSecondary: null };
  for (const p of history) {
    if (p.value > (records.best?.value ?? 0)) records.best = { value: p.value, date: p.date };
    if (p.secondary !== null && p.secondary > (records.bestSecondary?.value ?? 0))
      records.bestSecondary = { value: p.secondary, date: p.date };
  }
  return records;
}

// The most recent session that included the lift, optionally ignoring one log
// (the one being edited).
export function lastSection(logs: DatedLog[], def: LiftDef, excludeId?: string): { date: string; section: LiftSection } | null {
  let latest: { date: string; section: LiftSection } | null = null;
  for (const log of logs) {
    if (log.id === excludeId || (latest && log.datetime <= latest.date)) continue;
    const section = liftSection(log.data, def);
    if (section) latest = { date: log.datetime, section };
  }
  return latest;
}

// "225 × 5 × 3, 235 × 3" (weight × reps × sets), or "10 × 3" for bodyweight.
export function describeWork(section: LiftSection, kind: LiftKind): string {
  return section.work
    .filter((s) => s.reps > 0)
    .map((s) => [kind === "weighted" ? count(s.weight) : null, s.reps, repeats(s) > 1 ? repeats(s) : null].filter((n) => n !== null).join(" × "))
    .join(", ");
}

export const unitFor = (kind: LiftKind) => (kind === "weighted" ? "lbs" : "reps");

// ── the entry form ───────────────────────────────────────────────────────────
// Inputs hold "" while a number is being typed.
export interface SetRow {
  reps: number | "";
  weight: number | "";
  sets: number | "";
}

export interface LiftForm {
  included: boolean; // whether this lift is part of the session being entered
  warmup: SetRow[];
  work: SetRow[];
}

const row = (reps: number, weight: number, sets: number): SetRow => ({ reps, weight, sets });

// Starting rows for a lift that has never been logged.
export function defaultForm(def: LiftDef): LiftForm {
  if (def.kind === "bodyweight") return { included: false, warmup: [], work: [row(0, 0, 1)] };
  if (def.key === "deadlift") return { included: false, warmup: [row(5, 0, 1), row(3, 0, 1)], work: [row(5, 0, 1)] };
  return { included: false, warmup: [row(5, 45, 2), row(5, 0, 1), row(3, 0, 1), row(2, 0, 1)], work: [row(5, 0, 3)] };
}

export const blankRow = (previous?: SetRow): SetRow => (previous ? { ...previous } : row(5, 0, 1));

export function formFromSection(section: LiftSection, included: boolean): LiftForm {
  const rows = (list: SetEntry[]) => list.map((s) => row(s.reps, count(s.weight), repeats(s)));
  return { included, warmup: rows(section.warmup), work: rows(section.work) };
}

const filled = (n: number | "") => (n === "" ? 0 : n);

// Why an included lift can't be saved yet, or null if it can.
export function formError(def: LiftDef, form: LiftForm): string | null {
  if (form.work.length === 0) return `${def.name}: add at least one working set.`;
  for (const s of form.work) {
    if (filled(s.reps) < 1) return `${def.name}: every working set needs reps.`;
    if (def.kind === "weighted" && filled(s.weight) <= 0) return `${def.name}: every working set needs a weight.`;
    if (filled(s.sets) < 1) return `${def.name}: sets must be at least 1.`;
  }
  for (const s of form.warmup) {
    if (filled(s.weight) > 0 && filled(s.reps) < 1) return `${def.name}: a warm-up set is missing reps.`;
  }
  return null;
}

// What gets stored for an included lift. Warm-up rows left without a weight
// are dropped.
export function sectionToStore(def: LiftDef, form: LiftForm): LiftSection | SetEntry[] {
  const sets = (s: SetRow) => Math.max(1, Math.floor(filled(s.sets)));
  if (def.kind === "bodyweight") return form.work.map((s) => ({ reps: filled(s.reps), sets: sets(s) }));
  const rows = (list: SetRow[]) => list.map((s) => ({ reps: filled(s.reps), weight: filled(s.weight), sets: sets(s) }));
  return { warmup: rows(form.warmup.filter((s) => filled(s.weight) > 0)), work: rows(form.work) };
}
