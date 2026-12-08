// Exercises the real signup -> auth -> activity -> location -> log path
// against a running server + real Postgres. Run in CI after `prisma db push`,
// or locally against `npm run dev` + a local Postgres:
//   BASE_URL=http://localhost:3000 node scripts/smoke-test.mjs

const BASE = process.env.BASE_URL || "http://localhost:3000";

let failures = 0;

function assert(cond, msg) {
  if (cond) {
    console.log(`ok: ${msg}`);
  } else {
    failures++;
    console.error(`FAIL: ${msg}`);
  }
}

async function main() {
  const email = `smoke-${Date.now()}@example.com`;
  const password = "smoketest123";

  let res = await fetch(`${BASE}/api/health`);
  assert(res.status === 200, "GET /api/health returns 200");

  res = await fetch(`${BASE}/api/auth/signup`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ email, password }),
  });
  assert(res.status === 201, "POST /api/auth/signup returns 201");
  const signup = await res.json();
  assert(!!signup.token, "signup response includes a token");
  const token = signup.token;
  const auth = { Authorization: `Bearer ${token}`, "Content-Type": "application/json" };

  res = await fetch(`${BASE}/api/auth/me`, { headers: auth });
  assert(res.status === 200, "GET /api/auth/me returns 200 with a valid token");

  res = await fetch(`${BASE}/api/activities`);
  assert(res.status === 401, "GET /api/activities without a token is rejected");

  res = await fetch(`${BASE}/api/activities`, {
    method: "POST",
    headers: auth,
    body: JSON.stringify({ slug: "golfing", display_name: "Smoke Golf" }),
  });
  assert(res.status === 201, "POST /api/activities returns 201");
  const activity = await res.json();
  assert(activity.display_name === "Smoke Golf", "POST /api/activities keeps a custom display name");

  res = await fetch(`${BASE}/api/activities`, { method: "POST", headers: auth, body: JSON.stringify({ slug: "golfing" }) });
  assert(res.status === 409, "adding an activity twice is rejected");
  res = await fetch(`${BASE}/api/activities`, { method: "POST", headers: auth, body: JSON.stringify({ slug: "no-such-sport" }) });
  assert(res.status === 400, "adding an unknown activity type is rejected");
  res = await fetch(`${BASE}/api/activities/types`, { headers: auth });
  const types = await res.json();
  assert(res.status === 200 && types.some((t) => t.slug === "tennis"), "GET /api/activities/types lists the known types");
  res = await fetch(`${BASE}/api/activities`, { method: "POST", headers: auth, body: JSON.stringify({ slug: "tennis" }) });
  const tennis = await res.json();
  assert(res.status === 201 && tennis.display_name === "Tennis", "an added activity defaults to its type's name");
  assert(tennis.placement_row === activity.placement_row + 1, "an added activity is placed after the existing ones");
  res = await fetch(`${BASE}/api/activities/${tennis.id}`, { method: "PATCH", headers: auth, body: JSON.stringify({ display_name: "  Pickleball ", is_active: false }) });
  const renamed = await res.json();
  assert(renamed.display_name === "Pickleball" && renamed.is_active === false, "PATCH /api/activities/:id renames and deactivates");
  res = await fetch(`${BASE}/api/activities/${tennis.id}`, { method: "PATCH", headers: auth, body: JSON.stringify({ display_name: "   " }) });
  assert(res.status === 400, "a blank display name is rejected");

  res = await fetch(`${BASE}/api/activities`, { headers: auth });
  assert(res.status === 200, "GET /api/activities returns 200");
  const activities = await res.json();
  assert(
    Array.isArray(activities) && activities.some((a) => a.id === activity.id),
    "created activity appears in the activities list"
  );
  assert(
    activities.slice(0, 2).map((a) => a.slug).join() === "weight,lifting",
    "a new account starts with the starter activities, in order"
  );

  res = await fetch(`${BASE}/api/locations`, {
    method: "POST",
    headers: auth,
    body: JSON.stringify({ activity_id: activity.id, name: "Smoke Course", lat: 41.9, lon: -87.6 }),
  });
  assert(res.status === 201, "POST /api/locations returns 201");
  const location = await res.json();

  const datetime = new Date().toISOString();
  res = await fetch(`${BASE}/api/logs`, {
    method: "POST",
    headers: auth,
    body: JSON.stringify({
      activity_id: activity.id,
      datetime,
      location_id: location.id,
      data: { holes: 9, score: 40 },
    }),
  });
  assert(res.status === 200, "POST /api/logs (upsert) returns 200");

  res = await fetch(`${BASE}/api/logs?activity_id=${activity.id}`, { headers: auth });
  assert(res.status === 200, "GET /api/logs returns 200");
  const logs = await res.json();
  assert(Array.isArray(logs) && logs.length > 0, "created log appears in the logs list");

  res = await fetch(`${BASE}/api/logs/latest`, { headers: auth });
  assert(res.status === 200, "GET /api/logs/latest returns 200");
  const latest = await res.json();
  assert(
    latest.length === 1 && latest[0].slug === "golfing" && new Date(latest[0].datetime).toISOString() === datetime,
    "latest log time per activity is reported by slug"
  );

  res = await fetch(`${BASE}/api/logs/timeline?from=${encodeURIComponent(new Date(Date.parse(datetime) - 1000).toISOString())}`, { headers: auth });
  const timeline = await res.json();
  assert(
    res.status === 200 && timeline.length === 1 && timeline[0].slug === "golfing" && new Date(timeline[0].datetime).toISOString() === datetime,
    "GET /api/logs/timeline lists slug and time without log bodies"
  );
  assert(!("data" in timeline[0]), "timeline rows carry no log data");
  assert(!("meters" in timeline[0]) && !("seconds" in timeline[0]), "a log without distance or duration has neither on the timeline");
  {
    // Distance and duration come through for logs that have them.
    const at = "2019-03-01T10:00:00.000Z";
    for (const [offset, data] of [[0, { distance: 5000, moving_time: 1500, elapsed_time: 1600 }], [1, { duration_min: 45 }], [2, { duration: 30, distance: "far" }]]) {
      await fetch(`${BASE}/api/logs`, { method: "POST", headers: auth, body: JSON.stringify({ activity_id: tennis.id, datetime: new Date(Date.parse(at) + offset * 60000).toISOString(), data }) });
    }
    const rows = await (await fetch(`${BASE}/api/logs/timeline?from=${encodeURIComponent(at)}&to=${encodeURIComponent("2019-03-02T00:00:00.000Z")}`, { headers: auth })).json();
    assert(rows.length === 3 && rows[0].meters === 5000 && rows[0].seconds === 1500, "timeline carries a run's distance and moving time");
    assert(rows[1].seconds === 2700 && !("meters" in rows[1]), "timeline converts a session's minutes to seconds");
    assert(rows[2].seconds === 1800 && !("meters" in rows[2]), "timeline ignores a non-numeric distance");
  }
  res = await fetch(`${BASE}/api/logs/timeline?from=${encodeURIComponent(new Date(Date.parse(datetime) + 1000).toISOString())}`, { headers: auth });
  assert((await res.json()).length === 0, "timeline respects from");
  res = await fetch(`${BASE}/api/logs/timeline`, { headers: auth });
  assert(res.status === 400, "timeline requires from");

  res = await fetch(`${BASE}/api/schedule`, { headers: auth });
  assert(res.status === 200, "GET /api/schedule returns 200");
  const initial = await res.json();
  assert(initial.schedule === null, "a new user has no schedule yet");
  assert(
    initial.workout_activities.some((a) => a.slug === "golfing"),
    "the created activity is schedulable"
  );

  res = await fetch(`${BASE}/api/schedule`, {
    method: "PUT",
    headers: auth,
    body: JSON.stringify({ timezone: "UTC", days: { 1: ["no-such-activity"] } }),
  });
  assert(res.status === 400, "PUT /api/schedule rejects an unknown activity slug");

  const everyDay = Object.fromEntries([1, 2, 3, 4, 5, 6, 7].map((d) => [d, ["golfing"]]));
  res = await fetch(`${BASE}/api/schedule`, {
    method: "PUT",
    headers: auth,
    body: JSON.stringify({ timezone: "UTC", days: everyDay }),
  });
  assert(res.status === 200, "PUT /api/schedule saves a plan");

  res = await fetch(`${BASE}/api/schedule/adherence`, { headers: auth });
  assert(res.status === 200, "GET /api/schedule/adherence returns 200");
  const adherence = await res.json();
  const todayRow = adherence.days.find((d) => d.date === adherence.today);
  assert(adherence.days.length === 7, "adherence defaults to a 7-day week");
  assert(todayRow?.status === "met", "today's log counts toward today's plan");
  assert(adherence.currentStreak === 1, "streak is 1 after today's workout");

  // Server-side filtering of the log list.
  const older = new Date(Date.parse(datetime) - 3 * 86400000).toISOString();
  res = await fetch(`${BASE}/api/logs`, {
    method: "POST",
    headers: auth,
    body: JSON.stringify({ activity_id: activity.id, datetime: older, data: { holes: 9, score: 50 } }),
  });
  const olderLog = await res.json();
  const q = (params) => fetch(`${BASE}/api/logs?activity_id=${activity.id}&${params}`, { headers: auth });
  // slim=1 strips the GPS route but keeps the numbers.
  res = await fetch(`${BASE}/api/logs`, {
    method: "POST",
    headers: auth,
    body: JSON.stringify({ activity_id: tennis.id, datetime: "2020-01-01T00:00:00.000Z", data: { distance: 5000, map: { summary_polyline: "abc" } } }),
  });
  const slim = await (await fetch(`${BASE}/api/logs?activity_id=${tennis.id}&slim=1`, { headers: auth })).json();
  const full = await (await fetch(`${BASE}/api/logs?activity_id=${tennis.id}`, { headers: auth })).json();
  // Tennis has other logs by now; pick the one posted above.
  const posted = (rows) => rows.find((r) => new Date(r.datetime).toISOString() === "2020-01-01T00:00:00.000Z");
  assert(posted(slim)?.data.distance === 5000 && !("map" in posted(slim).data), "slim=1 drops data.map and keeps the rest");
  assert(posted(full)?.data.map?.summary_polyline === "abc", "without slim the route is returned");
  res = await q("order=desc&limit=1");
  let rows = await res.json();
  assert(res.status === 200 && rows.length === 1 && rows[0].id === logs[0].id, "order=desc&limit=1 returns only the newest log");
  res = await q(`to=${encodeURIComponent(new Date(Date.parse(datetime) - 86400000).toISOString())}`);
  rows = await res.json();
  assert(rows.length === 1 && rows[0].id === olderLog.id, "to= bounds the list");
  res = await q(`from=${encodeURIComponent(datetime)}`);
  rows = await res.json();
  assert(rows.length === 1 && rows[0].id === logs[0].id, "from= bounds the list (inclusive)");
  res = await q("limit=0");
  assert(res.status === 400, "an invalid limit is rejected");
  res = await q("from=nope");
  assert(res.status === 400, "an invalid from date is rejected");
  await fetch(`${BASE}/api/logs/${olderLog.id}`, { method: "DELETE", headers: auth });

  // Editing and deleting a log in place.
  const logId = logs[0].id;
  res = await fetch(`${BASE}/api/logs/${logId}`, {
    method: "PATCH",
    headers: auth,
    body: JSON.stringify({ data: { holes: 18, score: 85 } }),
  });
  assert(res.status === 200, "PATCH /api/logs/:id returns 200");
  const patched = await res.json();
  assert(
    patched.data.holes === 18 && patched.location_id === location.id && new Date(patched.datetime).toISOString() === datetime,
    "PATCH changes data and leaves datetime/location alone"
  );
  res = await fetch(`${BASE}/api/logs?activity_id=${activity.id}`, { headers: auth });
  assert((await res.json()).length === 1, "editing a log does not create a second one");

  res = await fetch(`${BASE}/api/logs/${logId}`, {
    method: "PATCH",
    headers: auth,
    body: JSON.stringify({ datetime: "not-a-date" }),
  });
  assert(res.status === 400, "PATCH /api/logs/:id rejects an invalid datetime");

  res = await fetch(`${BASE}/api/logs`, {
    method: "POST",
    headers: auth,
    body: JSON.stringify({ activity_id: activity.id, datetime: "not-a-date", data: {} }),
  });
  assert(res.status === 400, "POST /api/logs rejects an invalid datetime");

  // A second user can't touch the first user's log or attach their location.
  res = await fetch(`${BASE}/api/auth/signup`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ email: `smoke-other-${Date.now()}@example.com`, password }),
  });
  const otherAuth = { Authorization: `Bearer ${(await res.json()).token}`, "Content-Type": "application/json" };
  res = await fetch(`${BASE}/api/logs/${logId}`, { method: "PATCH", headers: otherAuth, body: JSON.stringify({ data: {} }) });
  assert(res.status === 404, "PATCH /api/logs/:id is scoped to the owner");
  res = await fetch(`${BASE}/api/activities`, {
    method: "POST",
    headers: otherAuth,
    body: JSON.stringify({ slug: "golfing", display_name: "Other Golf" }),
  });
  const otherActivity = await res.json();
  res = await fetch(`${BASE}/api/logs`, {
    method: "POST",
    headers: otherAuth,
    body: JSON.stringify({ activity_id: otherActivity.id, datetime, location_id: location.id, data: {} }),
  });
  assert(res.status === 400, "POST /api/logs rejects another user's location");

  // Activity settings merge rather than replace.
  res = await fetch(`${BASE}/api/activities/${activity.id}`, {
    method: "PATCH",
    headers: auth,
    body: JSON.stringify({ settings: { counts_as_workout: true } }),
  });
  assert(res.status === 200, "PATCH /api/activities/:id accepts settings");
  res = await fetch(`${BASE}/api/activities/${activity.id}`, {
    method: "PATCH",
    headers: auth,
    body: JSON.stringify({ settings: { other: 1 } }),
  });
  const merged = (await res.json()).settings;
  assert(merged?.counts_as_workout === true && merged?.other === 1, "activity settings are merged, not replaced");

  // Export: everything of the caller's, nothing of anyone else's, no password.
  res = await fetch(`${BASE}/api/export`);
  assert(res.status === 401, "GET /api/export without a token is rejected");
  res = await fetch(`${BASE}/api/export`, { headers: auth });
  const exportText = await res.text();
  const exported = JSON.parse(exportText);
  assert(res.status === 200 && /attachment/.test(res.headers.get("content-disposition") ?? ""), "GET /api/export is a download");
  assert(
    exported.user.email === email && exported.activities.some((a) => a.id === activity.id) && exported.locations.length === 1,
    "export holds the caller's account, activities and locations"
  );
  assert(exported.logs.some((l) => l.id === logId) && exported.logs.every((l) => l.user_id === exported.activities[0].user_id), "export holds only the caller's logs");
  assert(!exportText.includes("password") && !exportText.includes("Other Golf"), "export leaks no password or other users' data");

  res = await fetch(`${BASE}/api/logs/${logId}`, { method: "DELETE", headers: auth });
  assert(res.status === 200, "DELETE /api/logs/:id returns 200");
  res = await fetch(`${BASE}/api/logs?activity_id=${activity.id}`, { headers: auth });
  assert((await res.json()).length === 0, "deleted log is gone");

  if (failures > 0) {
    console.error(`\n${failures} smoke test check(s) failed`);
    process.exit(1);
  }
  console.log("\nAll smoke tests passed");
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
