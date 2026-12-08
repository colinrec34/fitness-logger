// The dashboard against the in-memory API: activity cards on the left, the
// athletic profile on the right. Maps and charts are stubbed.
import { configure, fireEvent, render, screen, within } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { MemoryRouter } from "react-router-dom";
import { describe, expect, it, vi } from "vitest";

import { installFakeApi } from "../test/fakeApi";
import type { FakeActivity, FakeLog } from "../test/fakeApi";

vi.mock("react-leaflet", async () => (await import("../test/leafletMock")).leafletMock);
const authState = vi.hoisted(() => ({ activities: [] as { slug: string; id: string }[], refreshActivities: async () => {} }));
vi.mock("../context/AuthContext", () => ({
  useAuth: () => authState,
  useActivityId: (slug: string) => authState.activities.find((a) => a.slug === slug)?.id ?? "",
}));

import Home from "./Home";

// Cards and the profile are lazy chunks; the first import can take a while.
configure({ asyncUtilTimeout: 5000 });

const activity = (slug: string, name: string, row: number, over: Partial<FakeActivity> = {}): FakeActivity => ({
  id: `act-${slug}`,
  slug,
  display_name: name,
  placement_row: row,
  placement_col: 0,
  is_active: true,
  settings: null,
  ...over,
});
const daysAgo = (n: number) => {
  const d = new Date();
  d.setHours(9, 0, 0, 0);
  d.setDate(d.getDate() - n);
  return d.toISOString();
};
let id = 0;
const log = (slug: string, ago: number, data: Record<string, unknown>): FakeLog => ({
  id: `log-${id++}`,
  user_id: "u1",
  activity_id: `act-${slug}`,
  datetime: daysAgo(ago),
  location_id: null,
  data,
});
const squat = (weight: number) => ({ squat: { warmup: [], work: [{ reps: 5, weight, sets: 3 }] } });
const MILE = 1609.34;

function setup(activities: FakeActivity[], logs: FakeLog[]) {
  authState.activities = activities;
  installFakeApi({ activities, logs });
  render(
    <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>
      <MemoryRouter>
        <Home />
      </MemoryRouter>
    </QueryClientProvider>
  );
}
const panel = (name: RegExp) => screen.findByRole("region", { name });
const stat = (root: HTMLElement, label: string) => within(root).getByText(label).parentElement!.textContent;

describe("dashboard", () => {
  it("shows every activity as a card, newest first, with weight only in the profile", async () => {
    setup(
      [activity("weight", "Weight", 0), activity("lifting", "Lifting", 1), activity("running", "Running", 2), activity("tennis", "Tennis", 3)],
      [
        log("weight", 0, { weight: 181.4 }),
        log("lifting", 5, squat(225)),
        log("running", 1, { name: "Morning Run", distance: 5 * MILE, moving_time: 2550, total_elevation_gain: 100, map: { summary_polyline: "_p~iF~ps|U_ulLnnqC" } }),
      ]
    );
    const cards = await screen.findByRole("region", { name: "Activities" });
    await within(cards).findByRole("heading", { name: /Morning Run/ });
    await within(cards).findByRole("heading", { name: /Last Lifting Session/ });
    await within(cards).findByRole("heading", { name: /Last Tennis Session/ });
    const titles = within(cards).getAllByRole("heading", { level: 3 }).map((h) => h.textContent);
    // Run (1 day ago), lifting (5 days ago), then never-logged tennis.
    expect(titles.map((t) => t!.replace(/^\S+\s/, ""))).toEqual(["Morning Run", "Last Lifting Session", "Last Tennis Session"]);
    expect(within(cards).queryByText(/Body weight/i)).toBeNull();
    expect(within(cards).getByText("Back Squat:").closest("li")!.textContent).toBe("Back Squat: 225 × 5 × 3 lbs");

    const weight = await panel(/Body weight/);
    await within(weight).findByText("Latest");
    expect(stat(weight, "Latest")).toContain("181.4 lbs");
  });

  it("the profile shows run totals and records without downloading routes, lift bests with goal progress, and session stats", async () => {
    const run = (ago: number, miles: number, gain: number) =>
      log("running", ago, { name: "Run", distance: miles * MILE, moving_time: miles * 540, total_elevation_gain: gain, map: { summary_polyline: "abc" } });
    setup(
      [activity("lifting", "Lifting", 0), activity("running", "Running", 1), activity("basketball", "Hoops", 2)],
      [run(1, 3, 30), run(8, 6.2, 150), log("lifting", 2, squat(240)), log("lifting", 9, squat(150)), log("basketball", 3, { duration_min: 60, games: 4, players: 8 })]
    );

    const running = await panel(/Running/);
    await within(running).findByText("Longest run");
    expect(stat(running, "Longest run")).toContain("6.20 mi");
    expect(stat(running, "All time")).toContain("9 mi");
    expect(stat(running, "Most climb")).toContain("492 ft");

    const lifting = await panel(/Lifting/);
    expect((await within(lifting).findByText("Back Squat")).closest("li")!.textContent).toContain("240 lbs · est. 1RM 280");
    expect(within(lifting).getByRole("progressbar", { name: "Back Squat goal progress" }).getAttribute("aria-valuenow")).toBe("80");
    expect(lifting.textContent).toContain("80% of 300 lbs goal");

    const hoops = await panel(/Hoops/);
    await within(hoops).findByText("Total games");
    expect(stat(hoops, "Total games")).toContain("4");

    const year = await panel(/Past year/);
    await within(year).findByText("Workouts");
    expect(stat(year, "Workouts")).toContain("5");
    expect(stat(year, "Streak")).toContain("no schedule set");

    // The run totals came from the route-free request.
    const calls = (globalThis.fetch as unknown as { mock: { calls: [string][] } }).mock.calls.map((c) => String(c[0]));
    expect(calls.some((u) => u.includes("activity_id=act-running") && u.includes("slim=1"))).toBe(true);
    expect(calls.some((u) => u.includes("activity_id=act-running") && !u.includes("slim=1") && !u.includes("limit=1"))).toBe(false);
  });

  it("a new account sees its starter cards empty and a link-free profile that doesn't break", async () => {
    setup([activity("weight", "Weight", 0), activity("lifting", "Lifting", 1)], []);
    const cards = await screen.findByRole("region", { name: "Activities" });
    expect(await within(cards).findByText("No sessions logged yet.")).toBeTruthy();
    expect(await within(await panel(/Body weight/)).findByText("No weigh-ins yet.")).toBeTruthy();
    expect(await within(await panel(/Lifting/)).findByText("No lifts logged yet.")).toBeTruthy();
  });

  it("logs a weigh-in from the profile and offers Log shortcuts on manual activities only", async () => {
    setup(
      [activity("weight", "Weight", 0), activity("running", "Running", 1), activity("tennis", "Tennis", 2)],
      [log("running", 1, { name: "Run", distance: 3 * MILE, moving_time: 1500 })]
    );
    const weight = await panel(/Body weight/);
    fireEvent.change(await within(weight).findByLabelText("Weigh-in now"), { target: { value: "0" } });
    fireEvent.click(within(weight).getByText("Save"));
    await within(weight).findByText("No weigh-ins yet.");

    fireEvent.change(within(weight).getByLabelText("Weigh-in now"), { target: { value: "182.5" } });
    fireEvent.click(within(weight).getByText("Save"));
    await within(weight).findByText("Latest");
    expect(stat(weight, "Latest")).toContain("182.5 lbs");

    const cards = screen.getByRole("region", { name: "Activities" });
    expect((await within(cards).findByRole("link", { name: "Log tennis" })).getAttribute("href")).toBe("/tennis");
    await within(cards).findByRole("heading", { name: /Run/ });
    // Runs are imported, so there's nothing to log by hand.
    expect(within(cards).queryByRole("link", { name: /^Log run/i })).toBeNull();
  });

  it("has a section switch for phones, starting on activities", async () => {
    setup([activity("lifting", "Lifting", 0)], []);
    const switcher = await screen.findByRole("group", { name: "Dashboard section" });
    const [activitiesTab, profileTab] = within(switcher).getAllByRole("button");
    expect(activitiesTab.getAttribute("aria-pressed")).toBe("true");
    expect(screen.getByRole("region", { name: "Athletic profile" }).className).toContain("hidden lg:block");
    fireEvent.click(profileTab);
    expect(screen.getByRole("region", { name: "Athletic profile" }).className).not.toContain("hidden");
    expect(screen.getByRole("region", { name: "Activities" }).className).toContain("hidden lg:block");
  });

  it("with no activities at all, points to Settings", async () => {
    setup([], []);
    expect(await screen.findByText("Add one in Settings")).toBeTruthy();
  });
});
