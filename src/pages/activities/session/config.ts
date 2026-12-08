// Per-activity configuration for the shared "session with a location" page
// (SessionActivityPage) and dashboard card (SessionHomeCard). Adding such an
// activity means adding an entry here; no new page component is needed.

import type { LogRow } from "../../../api/client";

export type FieldValue = number | string;
export type SessionValues = Record<string, FieldValue>;
export type SessionData = Record<string, unknown> & { notes?: string };
export type SessionLog = LogRow<SessionData>;

export interface FieldDef {
  key: string;
  label: string;
  type: "number" | "text";
  // Value a fresh form starts with (default 0 / "").
  initial?: FieldValue;
}

export interface StatItem {
  label: string;
  value: string | number;
}

export interface SessionConfig {
  slug: string;
  emoji: string;
  // Used in headings: "Log a {name} Session", "{name} Statistics".
  name: string;
  // Dashboard card title when the latest session has no location.
  cardFallbackTitle?: string;
  // Form fields besides date, location and notes; keys are the log's data keys.
  fields: FieldDef[];
  // One-line description of a session in the history list.
  summary: (d: SessionData) => string;
  stats: (logs: SessionLog[]) => StatItem[];
  // Number shown per session in the map marker tooltip.
  mapMetric: { key: string; unit: string };
  mapCenter: [number, number];
  mapZoom: number;
  // Rows on the dashboard card; a row is skipped when its value is empty.
  card: { label: string; value: (d: SessionData) => string | number | null | undefined }[];
}

export const num = (d: SessionData | undefined, key: string): number => {
  const v = Number(d?.[key]);
  return Number.isFinite(v) ? v : 0;
};
const str = (d: SessionData, key: string): string => (d[key] == null ? "" : String(d[key]));
const sum = (logs: SessionLog[], key: string) => logs.reduce((s, l) => s + num(l.data, key), 0);
const hours = (logs: SessionLog[], key: string) => (sum(logs, key) / 60).toFixed(1);
const present = (d: SessionData, key: string) => (d[key] == null || d[key] === "" ? null : (d[key] as string | number));

export function initialValues(config: SessionConfig): SessionValues {
  return Object.fromEntries(config.fields.map((f) => [f.key, f.initial ?? (f.type === "number" ? 0 : "")]));
}

export function valuesFromLog(config: SessionConfig, d: SessionData): SessionValues {
  return Object.fromEntries(config.fields.map((f) => [f.key, f.type === "number" ? num(d, f.key) : str(d, f.key)]));
}

const COLORADO: [number, number] = [39.5, -106.0];
const SOCAL: [number, number] = [34.0, -118.5];

// Basketball, volleyball and tennis only differ in what a "game" is called.
function courtSport(slug: string, name: string, emoji: string, unitKey: "games" | "sets"): SessionConfig {
  const unitLabel = unitKey === "games" ? "Games" : "Sets";
  return {
    slug,
    emoji,
    name,
    fields: [
      { key: "duration_min", label: "Duration (minutes)", type: "number", initial: 60 },
      { key: unitKey, label: unitLabel, type: "number" },
      { key: "players", label: "Players", type: "number" },
    ],
    summary: (d) => `${num(d, "duration_min")} min · ${num(d, unitKey)} ${unitKey} · ${num(d, "players")} players`,
    stats: (logs) => {
      const count = logs.length || 1;
      return [
        { label: "Total sessions", value: logs.length },
        { label: `Total ${unitKey}`, value: sum(logs, unitKey) },
        { label: "Total hours", value: hours(logs, "duration_min") },
        { label: "Average duration (min)", value: (sum(logs, "duration_min") / count).toFixed(0) },
        { label: "Average players", value: (sum(logs, "players") / count).toFixed(1) },
      ];
    },
    mapMetric: { key: unitKey, unit: unitKey },
    mapCenter: COLORADO,
    mapZoom: 7,
    card: [
      { label: "Duration", value: (d) => `${num(d, "duration_min")} min` },
      { label: unitLabel, value: (d) => present(d, unitKey) },
      { label: "Players", value: (d) => present(d, "players") },
    ],
  };
}

export const surfing: SessionConfig = {
  slug: "surfing",
  emoji: "🏄",
  name: "Surf",
  cardFallbackTitle: "Last Surf Session",
  fields: [
    { key: "board", label: "Board", type: "text" },
    { key: "height", label: "Wave Height (e.g. 3–4 ft)", type: "text" },
    { key: "duration", label: "Duration (minutes)", type: "number" },
    { key: "waves", label: "Waves Caught", type: "number" },
  ],
  summary: (d) =>
    [`${num(d, "duration")} minutes`, `${num(d, "waves")} waves`, str(d, "height"), str(d, "board")].filter(Boolean).join(" · "),
  stats: (logs) => [
    { label: "Total sessions", value: logs.length },
    { label: "Total waves caught", value: sum(logs, "waves") },
    { label: "Total hours", value: hours(logs, "duration") },
  ],
  mapMetric: { key: "waves", unit: "waves" },
  mapCenter: SOCAL,
  mapZoom: 8,
  card: [
    { label: "Board", value: (d) => present(d, "board") },
    { label: "Duration", value: (d) => `${num(d, "duration")} min` },
    { label: "Waves Caught", value: (d) => present(d, "waves") },
    { label: "Wave Height", value: (d) => present(d, "height") },
  ],
};

export const skiing: SessionConfig = {
  slug: "skiing",
  emoji: "⛷️",
  name: "Ski",
  fields: [
    { key: "runs", label: "Runs", type: "number" },
    { key: "vertical", label: "Vertical (ft)", type: "number" },
    { key: "duration", label: "Duration (minutes)", type: "number" },
  ],
  summary: (d) => `${num(d, "runs")} runs · ${num(d, "vertical").toLocaleString()} ft vert · ${num(d, "duration")} min`,
  stats: (logs) => [
    { label: "Total sessions", value: logs.length },
    { label: "Total runs", value: sum(logs, "runs") },
    { label: "Total vertical", value: `${sum(logs, "vertical").toLocaleString()} ft` },
    { label: "Total hours", value: hours(logs, "duration") },
  ],
  mapMetric: { key: "runs", unit: "runs" },
  mapCenter: COLORADO,
  mapZoom: 7,
  card: [
    { label: "Runs", value: (d) => present(d, "runs") },
    { label: "Vertical", value: (d) => `${num(d, "vertical").toLocaleString()} ft` },
    { label: "Duration", value: (d) => `${num(d, "duration")} min` },
  ],
};

export const snorkeling: SessionConfig = {
  slug: "snorkeling",
  emoji: "🤿",
  name: "Snorkeling",
  cardFallbackTitle: "Last Snorkeling Session",
  fields: [{ key: "duration", label: "Duration (minutes)", type: "number" }],
  summary: (d) => `${num(d, "duration")} minutes`,
  stats: (logs) => [
    { label: "Total sessions", value: logs.length },
    { label: "Total hours", value: hours(logs, "duration") },
  ],
  mapMetric: { key: "duration", unit: "min" },
  mapCenter: SOCAL,
  mapZoom: 8,
  card: [{ label: "Duration", value: (d) => `${num(d, "duration")} min` }],
};

interface GolfHole {
  par?: number;
  strokes: number;
}

// Average strokes over/under par across rounds that have a full scorecard
// with pars; null when no round qualifies.
export function averageVsPar(logs: SessionLog[]): number | null {
  const rounds = logs
    .map((l) => l.data?.holeScores as GolfHole[] | undefined)
    .filter((hs): hs is GolfHole[] => Array.isArray(hs) && hs.length > 0 && hs.every((h) => h.par != null));
  if (!rounds.length) return null;
  const total = rounds.reduce((s, hs) => s + hs.reduce((t, h) => t + (h.strokes - (h.par as number)), 0), 0);
  return total / rounds.length;
}

// Golf uses the shared page plus a course editor and scorecard (Golfing.tsx).
export const golfing: SessionConfig = {
  slug: "golfing",
  emoji: "⛳",
  name: "Golf",
  fields: [
    { key: "holes", label: "Holes", type: "number", initial: 9 },
    { key: "score", label: "Score", type: "number" },
    { key: "players", label: "Players", type: "number", initial: 2 },
  ],
  summary: (d) => `${num(d, "holes")} holes · ${num(d, "score").toLocaleString()} strokes · ${num(d, "players")} players`,
  stats: (logs) => {
    const count = logs.length || 1;
    const stats: StatItem[] = [
      { label: "Total rounds", value: logs.length },
      { label: "9-hole sessions", value: logs.filter((l) => num(l.data, "holes") === 9).length },
      { label: "18-hole sessions", value: logs.filter((l) => num(l.data, "holes") === 18).length },
      { label: "Total holes", value: sum(logs, "holes") },
      { label: "Average Score", value: (sum(logs, "score") / count).toFixed(1) },
      { label: "Average Players", value: (sum(logs, "players") / count).toFixed(1) },
    ];
    const vsPar = averageVsPar(logs);
    if (vsPar !== null) stats.push({ label: "Avg Score vs Par", value: `${vsPar >= 0 ? "+" : ""}${vsPar.toFixed(1)}` });
    return stats;
  },
  mapMetric: { key: "holes", unit: "holes" },
  mapCenter: COLORADO,
  mapZoom: 7,
  card: [
    { label: "Holes", value: (d) => present(d, "holes") },
    { label: "Score", value: (d) => (d.score == null ? null : num(d, "score").toLocaleString()) },
    { label: "Players", value: (d) => present(d, "players") },
  ],
};

export const sessionConfigs: Record<string, SessionConfig> = Object.fromEntries(
  [
    courtSport("basketball", "Basketball", "🏀", "games"),
    courtSport("volleyball", "Volleyball", "🏐", "sets"),
    courtSport("tennis", "Tennis", "🎾", "sets"),
    surfing,
    skiing,
    snorkeling,
    golfing,
  ].map((c) => [c.slug, c])
);
