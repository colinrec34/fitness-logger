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

export function installFakeApi(seed: { logs?: FakeLog[]; locations?: FakeLocation[] } = {}) {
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

    if (path === "/logs" && method === "GET") {
      const q = url.searchParams;
      let rows = logs.filter((l) => l.activity_id === q.get("activity_id"));
      if (q.get("from")) rows = rows.filter((l) => l.datetime >= q.get("from")!);
      if (q.get("to")) rows = rows.filter((l) => l.datetime <= q.get("to")!);
      rows.sort((a, b) => a.datetime.localeCompare(b.datetime));
      if (q.get("order") === "desc") rows.reverse();
      if (q.get("limit")) rows = rows.slice(0, Number(q.get("limit")));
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
  return { logs, locations, calls, writes: () => calls.filter((c) => c.method !== "GET") };
}
