// In-memory stand-in for the Express API, installed over global fetch, so
// page tests exercise the real client, hooks and components.
import { vi } from "vitest";

export interface FakeLog {
  id: string;
  user_id: string;
  activity_id: string;
  datetime: string;
  location_id: string | null;
  data: Record<string, unknown>;
}
export interface FakeLocation {
  id: string;
  user_id: string;
  activity_id: string;
  name: string;
  lat: number;
  lon: number;
  data?: unknown;
}

export interface FakeActivity {
  id: string;
  slug: string;
  display_name: string;
  placement_row: number;
  placement_col: number;
  is_active: boolean;
  settings?: Record<string, unknown> | null;
}

const TYPES = [
  { slug: "weight", display_name: "Weight" },
  { slug: "lifting", display_name: "Lifting" },
  { slug: "running", display_name: "Running", imported: true },
  { slug: "tennis", display_name: "Tennis" },
];

export function installFakeApi(seed: { logs?: FakeLog[]; locations?: FakeLocation[]; activities?: FakeActivity[]; adherence?: unknown } = {}) {
  const activities = [...(seed.activities ?? [])];
  const logs = [...(seed.logs ?? [])];
  const locations = [...(seed.locations ?? [])];
  const calls: { method: string; path: string; body: unknown }[] = [];
  let nextId = 1;

  const respond = (status: number, body: unknown) =>
    Promise.resolve(new Response(JSON.stringify(body), { status, headers: { "Content-Type": "application/json" } }));

  const fetchMock = vi.fn((input: RequestInfo | URL, init: RequestInit = {}) => {
    const url = new URL(String(input), "http://localhost");
    const method = (init.method ?? "GET").toUpperCase();
    const path = url.pathname.replace(/^\/api/, "");
    const body = init.body ? JSON.parse(String(init.body)) : undefined;
    calls.push({ method, path, body });

    if (path === "/auth/me") return respond(200, { id: "u1", email: "a@example.com" });
    if (path === "/activities" && method === "GET") {
      return respond(200, [...activities].sort((a, b) => a.placement_row - b.placement_row));
    }
    if (path === "/activities/types") return respond(200, TYPES);
    if (path === "/activities" && method === "POST") {
      const type = TYPES.find((t) => t.slug === body.slug);
      if (!type) return respond(400, { error: "Unknown activity type" });
      const created: FakeActivity = {
        id: `act-${type.slug}`,
        slug: type.slug,
        display_name: type.display_name,
        placement_row: Math.max(-1, ...activities.map((a) => a.placement_row)) + 1,
        placement_col: 0,
        is_active: true,
        settings: null,
      };
      activities.push(created);
      return respond(201, created);
    }
    if (path === "/activities/order" && method === "PUT") {
      (body.slugs as string[]).forEach((slug, i) => {
        activities.find((a) => a.slug === slug)!.placement_row = i;
      });
      return respond(200, activities);
    }
    const activityMatch = path.match(/^\/activities\/([^/]+)$/);
    if (activityMatch && method === "PATCH") {
      const i = activities.findIndex((a) => a.id === activityMatch[1]);
      if (i < 0) return respond(404, { error: "Activity not found" });
      const { settings, ...rest } = body;
      activities[i] = { ...activities[i], ...rest, ...(settings && { settings: { ...activities[i].settings, ...settings } }) };
      return respond(200, activities[i]);
    }
    if (path === "/schedule" && method === "GET") {
      return respond(200, { schedule: null, workout_activities: [] });
    }
    if (path === "/logs/latest") {
      // Newest log time per activity slug, like the server.
      const newest = new Map<string, string>();
      for (const l of logs) {
        const slug = activities.find((a) => a.id === l.activity_id)?.slug;
        if (slug && l.datetime > (newest.get(slug) ?? "")) newest.set(slug, l.datetime);
      }
      return respond(200, [...newest].map(([slug, datetime]) => ({ slug, datetime })));
    }
    if (path === "/logs/timeline") {
      const from = url.searchParams.get("from")!;
      const slugOf = (id: string) => activities.find((a) => a.id === id)?.slug ?? id.replace(/^act-/, "");
      return respond(
        200,
        logs
          .filter((l) => l.datetime >= from)
          .sort((a, b) => a.datetime.localeCompare(b.datetime))
          .map((l) => {
            const d = l.data as Record<string, number | undefined>;
            const minutes = d.duration_min ?? d.duration;
            const seconds = d.moving_time ?? d.elapsed_time ?? (minutes ? minutes * 60 : undefined);
            return { slug: slugOf(l.activity_id), datetime: l.datetime, ...(d.distance ? { meters: d.distance } : {}), ...(seconds ? { seconds } : {}) };
          })
      );
    }
    if (path === "/schedule/adherence") return respond(200, seed.adherence ?? { timezone: null, today: null, days: [], currentStreak: 0, bestStreak: 0 });
    if (path === "/logs" && method === "GET") {
      const q = url.searchParams;
      let rows = logs.filter((l) => l.activity_id === q.get("activity_id"));
      if (q.get("from")) rows = rows.filter((l) => l.datetime >= q.get("from")!);
      if (q.get("to")) rows = rows.filter((l) => l.datetime <= q.get("to")!);
      rows.sort((a, b) => a.datetime.localeCompare(b.datetime));
      if (q.get("order") === "desc") rows.reverse();
      if (q.get("limit")) rows = rows.slice(0, Number(q.get("limit")));
      if (q.get("slim") === "1") {
        return respond(200, rows.map((l) => ({ ...l, data: Object.fromEntries(Object.entries(l.data).filter(([k]) => k !== "map")) })));
      }
      return respond(200, rows);
    }
    if (path === "/logs" && method === "POST") {
      const created: FakeLog = { id: `log-${nextId++}`, user_id: "u1", location_id: null, ...body };
      logs.push(created);
      return respond(200, created);
    }
    const logMatch = path.match(/^\/logs\/([^/]+)$/);
    if (logMatch) {
      const i = logs.findIndex((l) => l.id === logMatch[1]);
      if (i < 0) return respond(404, { error: "Log not found" });
      if (method === "PATCH") {
        logs[i] = { ...logs[i], ...body };
        return respond(200, logs[i]);
      }
      if (method === "DELETE") {
        logs.splice(i, 1);
        return respond(200, { ok: true });
      }
    }
    if (path === "/locations" && method === "GET") {
      const activityId = url.searchParams.get("activity_id");
      return respond(200, locations.filter((l) => !activityId || l.activity_id === activityId));
    }
    if (path === "/locations" && method === "POST") {
      const created: FakeLocation = { id: `loc-${nextId++}`, user_id: "u1", ...body };
      locations.push(created);
      return respond(201, created);
    }
    return respond(404, { error: `no fake route for ${method} ${path}` });
  });

  vi.stubGlobal("fetch", fetchMock);
  return { activities, logs, locations, calls, writes: () => calls.filter((c) => c.method !== "GET") };
}
