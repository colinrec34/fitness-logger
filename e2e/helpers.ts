import type { APIRequestContext, Locator, Page } from "@playwright/test";

let counter = 0;

export interface Session {
  token: string;
  user: { id: string; email: string };
  email: string;
  password: string;
  // Calls the API as this user and returns the parsed body.
  api: <T = any>(method: string, path: string, body?: unknown) => Promise<T>; // eslint-disable-line @typescript-eslint/no-explicit-any
  // Adds an activity type and returns its id.
  addActivity: (slug: string) => Promise<string>;
  activityId: (slug: string) => Promise<string>;
}

// A fresh account, created through the API (new accounts start with Weight
// and Lifting).
export async function createUser(request: APIRequestContext): Promise<Session> {
  const email = `e2e-${Date.now()}-${process.pid}-${counter++}@example.com`;
  const password = "e2e-password";
  const res = await request.post("/api/auth/signup", { data: { email, password } });
  if (!res.ok()) throw new Error(`signup failed: ${res.status()} ${await res.text()}`);
  const { token, user } = await res.json();

  const api: Session["api"] = async (method, path, body) => {
    const r = await request.fetch(`/api${path}`, { method, data: body, headers: { Authorization: `Bearer ${token}` } });
    if (!r.ok()) throw new Error(`${method} ${path} failed: ${r.status()} ${await r.text()}`);
    return r.json();
  };
  const activityId = async (slug: string) => {
    const list = await api<{ id: string; slug: string }[]>("GET", "/activities");
    const found = list.find((a) => a.slug === slug);
    if (!found) throw new Error(`no ${slug} activity`);
    return found.id;
  };
  return { token, user, email, password, api, activityId, addActivity: async (slug) => (await api("POST", "/activities", { slug })).id };
}

// Opens pages already signed in as the user (the app keeps its session in
// localStorage).
export async function signIn(page: Page, session: Session) {
  await page.addInitScript(
    ([token, user]) => {
      localStorage.setItem("fl_token", token);
      localStorage.setItem("fl_user", user);
    },
    [session.token, JSON.stringify(session.user)]
  );
}

// The input, select or textarea under a form label (labels aren't wired with htmlFor).
export const field = (page: Page, label: string) =>
  page.locator("div").filter({ has: page.locator(`> label:text-is("${label}")`) }).locator("input, select, textarea").first();

export const daysAgo = (n: number, hour = 10) => {
  const d = new Date();
  d.setHours(hour, 30, 0, 0);
  d.setDate(d.getDate() - n);
  return d.toISOString();
};

// A short loop in Denver, polyline-encoded like the ingest stores it.
export const SAMPLE_POLYLINE = "kzlqFnyp_SwAc@yAg@wAc@uAc@qAa@q@`Bq@`Bo@|Ah@`@j@^zAd@xAd@vAb@tAb@";

export async function seedRun(session: Session, slug: "running" | "hiking", ago: number, miles: number, minutes: number, name: string) {
  const id = await session.activityId(slug);
  await session.api("POST", "/logs", {
    activity_id: id,
    datetime: daysAgo(ago, 7),
    data: {
      name,
      distance: miles * 1609.34,
      moving_time: minutes * 60,
      elapsed_time: minutes * 60 + 90,
      total_elevation_gain: 85,
      map: { summary_polyline: SAMPLE_POLYLINE },
    },
  });
}

// Runs `check` against the navbar links. On a phone they sit behind the Menu
// button, so the menu is opened for the check and closed again afterwards.
export async function withNav(page: Page, check: (nav: Locator) => Promise<void>) {
  const menu = page.getByRole("button", { name: "Menu", exact: true });
  const phone = await menu.isVisible();
  if (phone) await menu.click();
  await check(page.getByRole("navigation"));
  if (phone) await page.getByRole("button", { name: "Close", exact: true }).click();
}
