// Typed client for the Express API. Everything is scoped to the JWT user on
// the server; rows come back in the same snake_case shape as the database.

const BASE = "/api";
const TOKEN_KEY = "fl_token";
const USER_KEY = "fl_user";

export type User = { id: string; email: string };

export type ApiError = Error & { status?: number };

export interface Activity {
  id: string;
  slug: string;
  display_name: string;
  placement_row: number;
  placement_col: number;
  is_active: boolean;
  settings?: Record<string, unknown> | null;
}

export interface LogRow<D = Record<string, unknown>> {
  id: string;
  user_id: string;
  activity_id: string;
  datetime: string;
  location_id?: string | null;
  data: D;
  created_at?: string;
  updated_at?: string;
}

export interface LocationRow<D = unknown> {
  id: string;
  user_id: string;
  activity_id: string;
  name: string;
  lat: number;
  lon: number;
  data?: D | null;
  created_at?: string;
}

// ── auth state ───────────────────────────────────────────────────────────────
type AuthListener = (user: User | null) => void;
const listeners = new Set<AuthListener>();

function getToken(): string | null {
  return localStorage.getItem(TOKEN_KEY);
}

function setAuth(token: string, user: User) {
  localStorage.setItem(TOKEN_KEY, token);
  localStorage.setItem(USER_KEY, JSON.stringify(user));
  listeners.forEach((cb) => cb(user));
}

function clearAuth() {
  const had = getToken() !== null;
  localStorage.removeItem(TOKEN_KEY);
  localStorage.removeItem(USER_KEY);
  if (had) listeners.forEach((cb) => cb(null));
}

export async function apiFetch<T = unknown>(path: string, opts: RequestInit = {}): Promise<T> {
  const token = getToken();
  const res = await fetch(BASE + path, {
    ...opts,
    headers: {
      "Content-Type": "application/json",
      ...(token ? { Authorization: `Bearer ${token}` } : {}),
      ...(opts.headers || {}),
    },
  });
  let body: unknown = null;
  try {
    body = await res.json();
  } catch {
    /* no body */
  }
  if (!res.ok) {
    // An expired or revoked token signs the user out everywhere.
    if (res.status === 401 && token) clearAuth();
    const message = (body as { error?: string } | null)?.error || `Request failed (${res.status})`;
    const err: ApiError = new Error(message);
    err.status = res.status;
    throw err;
  }
  return body as T;
}

const json = (method: string, body: unknown): RequestInit => ({ method, body: JSON.stringify(body) });

export const auth = {
  // Resolves the stored session against the server; null if there is none or
  // it is no longer valid.
  async restore(): Promise<User | null> {
    if (!getToken()) return null;
    try {
      return await apiFetch<User>("/auth/me");
    } catch {
      clearAuth();
      return null;
    }
  },
  async signIn(email: string, password: string): Promise<User> {
    const { token, user } = await apiFetch<{ token: string; user: User }>("/auth/login", json("POST", { email, password }));
    setAuth(token, user);
    return user;
  },
  async signUp(email: string, password: string): Promise<User> {
    const { token, user } = await apiFetch<{ token: string; user: User }>("/auth/signup", json("POST", { email, password }));
    setAuth(token, user);
    return user;
  },
  signOut() {
    clearAuth();
  },
  // Fires with the user on sign-in/up and null on sign-out or a 401.
  onChange(cb: AuthListener): () => void {
    listeners.add(cb);
    return () => {
      listeners.delete(cb);
    };
  },
};

// ── activities ───────────────────────────────────────────────────────────────
// Downloads everything the caller owns as a JSON file.
export async function downloadExport(): Promise<void> {
  const data = await apiFetch<unknown>("/export");
  const url = URL.createObjectURL(new Blob([JSON.stringify(data, null, 2)], { type: "application/json" }));
  const link = document.createElement("a");
  link.href = url;
  link.download = `fitness-logger-export-${new Date().toISOString().slice(0, 10)}.json`;
  link.click();
  URL.revokeObjectURL(url);
}

export const listActivities = () => apiFetch<Activity[]>("/activities");

// A kind of activity the app has a page for. `imported` types have no entry
// form: their logs arrive from the Strava / Health Auto Export sync.
export interface ActivityType {
  slug: string;
  display_name: string;
  imported?: boolean;
}

export const listActivityTypes = () => apiFetch<ActivityType[]>("/activities/types");

// Adds one of the known types, placed after the existing activities.
export const addActivity = (slug: string) => apiFetch<Activity>("/activities", json("POST", { slug }));

// Mirrors countsAsWorkout in server/src/lib/schedule.js: weight never counts
// unless its settings say so; everything else does unless switched off.
export function countsAsWorkout(activity: Pick<Activity, "slug" | "settings">): boolean {
  const flag = activity.settings?.counts_as_workout;
  return typeof flag === "boolean" ? flag : activity.slug !== "weight";
}

export const updateActivity = (
  id: string,
  patch: Partial<Pick<Activity, "display_name" | "is_active">> & { settings?: Record<string, unknown> | null }
) => apiFetch<Activity>(`/activities/${id}`, json("PATCH", patch));

export const reorderActivities = (slugs: string[]) => apiFetch<Activity[]>("/activities/order", json("PUT", { slugs }));

// ── logs ─────────────────────────────────────────────────────────────────────
export interface LogQuery {
  activityId: string;
  from?: Date | string;
  to?: Date | string;
  order?: "asc" | "desc";
  limit?: number;
  // Leave out each log's GPS route (data.map).
  slim?: boolean;
}

const iso = (v: Date | string) => (typeof v === "string" ? v : v.toISOString());

export function listLogs<D = Record<string, unknown>>(q: LogQuery): Promise<LogRow<D>[]> {
  const params = new URLSearchParams({ activity_id: q.activityId });
  if (q.from) params.set("from", iso(q.from));
  if (q.to) params.set("to", iso(q.to));
  if (q.order) params.set("order", q.order);
  if (q.limit) params.set("limit", String(q.limit));
  if (q.slim) params.set("slim", "1");
  return apiFetch<LogRow<D>[]>(`/logs?${params}`);
}

export async function latestLog<D = Record<string, unknown>>(activityId: string): Promise<LogRow<D> | null> {
  const rows = await listLogs<D>({ activityId, order: "desc", limit: 1 });
  return rows[0] ?? null;
}

// Most recent log time per activity slug, newest first.
export const latestLogTimes = () => apiFetch<{ slug: string; datetime: string }[]>("/logs/latest");

// When the caller logged what, across all activities (no log bodies).
export interface TimelineEntry {
  slug: string;
  datetime: string;
  meters?: number; // distance, for runs and hikes
  seconds?: number; // duration, where the log has one
}

export const listTimeline = (from: Date) =>
  apiFetch<TimelineEntry[]>(`/logs/timeline?from=${encodeURIComponent(from.toISOString())}`);

export interface LogInput {
  datetime: string;
  location_id?: string | null;
  data: unknown;
}

// Creates a log, or overwrites the one at exactly that instant.
export const saveLog = <D = Record<string, unknown>>(activityId: string, input: LogInput) =>
  apiFetch<LogRow<D>>("/logs", json("POST", { activity_id: activityId, ...input }));

export const updateLog = <D = Record<string, unknown>>(id: string, patch: Partial<LogInput>) =>
  apiFetch<LogRow<D>>(`/logs/${id}`, json("PATCH", patch));

export const deleteLog = (id: string) => apiFetch<{ ok: true }>(`/logs/${id}`, { method: "DELETE" });

// ── locations ────────────────────────────────────────────────────────────────
export const listLocations = <D = unknown>(activityId?: string) =>
  apiFetch<LocationRow<D>[]>(`/locations${activityId ? `?activity_id=${encodeURIComponent(activityId)}` : ""}`);

export const createLocation = <D = unknown>(input: { activity_id: string; name: string; lat: number; lon: number; data?: D }) =>
  apiFetch<LocationRow<D>>("/locations", json("POST", input));

export const updateLocation = <D = unknown>(id: string, patch: { name?: string; lat?: number; lon?: number; data?: D }) =>
  apiFetch<LocationRow<D>>(`/locations/${id}`, json("PATCH", patch));
