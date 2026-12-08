// The records / weekly mileage / pace section of the run and hike pages,
// against the in-memory API. Charts render nothing in jsdom (no layout); the
// numbers around them are what's checked.
import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { MemoryRouter } from "react-router-dom";
import { describe, expect, it, vi } from "vitest";

import { installFakeApi } from "../../../test/fakeApi";
import type { FakeActivity, FakeLog } from "../../../test/fakeApi";
import Toaster from "../../../components/Toaster";

vi.mock("react-leaflet", async () => (await import("../../../test/leafletMock")).leafletMock);
const authState = vi.hoisted(() => ({ activities: [] as unknown[], refreshActivities: async () => {} }));
vi.mock("../../../context/AuthContext", () => ({
  useAuth: () => authState,
  useActivityId: (slug: string) => `act-${slug}`,
}));

import RouteActivityPage from "./RouteActivityPage";
import { routeConfigs } from "./types";

const MILE = 1609.34;
const activity = (slug: string, settings: Record<string, unknown> | null = null): FakeActivity => ({
  id: `act-${slug}`,
  slug,
  display_name: slug,
  placement_row: 0,
  placement_col: 0,
  is_active: true,
  settings,
});
const outing = (slug: string, id: string, daysAgo: number, miles: number, minutes: number, name: string): FakeLog => {
  const when = new Date();
  when.setHours(12, 0, 0, 0);
  when.setDate(when.getDate() - daysAgo);
  return { id, user_id: "u1", activity_id: `act-${slug}`, datetime: when.toISOString(), location_id: null, data: { name, distance: miles * MILE, moving_time: minutes * 60, total_elevation_gain: 100 } };
};

function setup(slug: "running" | "hiking", settings: Record<string, unknown> | null, logs: FakeLog[]) {
  const activities = [activity(slug, settings)];
  const api = installFakeApi({ activities, logs });
  authState.activities = api.activities;
  // Like the real context: re-read the list (the fake mutates it in place).
  authState.refreshActivities = async () => {
    authState.activities = [...api.activities];
  };
  const view = render(
    <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>
      <Toaster />
      <MemoryRouter>
        <RouteActivityPage config={routeConfigs[slug]} />
      </MemoryRouter>
    </QueryClientProvider>
  );
  return { api, view };
}
const row = (root: HTMLElement, label: string) => within(root).getByText(label).closest("li")!.textContent;

describe("run page insights", () => {
  it("shows records with honest pace labels and today's week against the goal", async () => {
    setup("running", { weekly_goal_miles: 10 }, [outing("running", "a", 0, 4, 32, "Today Run"), outing("running", "b", 40, 6.5, 65, "Long Run")]);
    const records = await screen.findByRole("region", { name: "Records" });
    expect(row(records, "Longest run")).toContain("6.50 mi");
    expect(row(records, "Longest run")).toContain("Long Run");
    // 4 mi in 32:00 is 8:00/mi; it counts for 1 mile and 5 km, and the 6.5 mi run (10:00/mi) for 10 km.
    expect(row(records, "Best pace, 1 mile or longer")).toContain("8:00 / mi");
    expect(row(records, "Best pace, 5 km or longer")).toContain("Today Run");
    expect(row(records, "Best pace, 10 km or longer")).toContain("10:00 / mi");
    expect(within(records).queryByText("Best pace, Half marathon or longer")).toBeNull();
    expect(records.textContent).toContain("whole-run averages");

    const weekly = screen.getByRole("region", { name: "Weekly mileage" });
    expect(weekly.textContent).toContain("This week: 4.0 mi of 10 mi");
    expect(within(weekly).getByRole("progressbar").getAttribute("aria-valuenow")).toBe("40");
    expect(screen.getByRole("region", { name: "Pace" })).toBeTruthy();
  });

  it("sets and clears the weekly goal on the activity's settings", async () => {
    const { api } = setup("running", null, [outing("running", "a", 0, 3, 27, "Run")]);
    const weekly = await screen.findByRole("region", { name: "Weekly mileage" });
    expect(within(weekly).queryByRole("progressbar")).toBeNull();

    fireEvent.click(within(weekly).getByText("Set a weekly goal"));
    fireEvent.change(within(weekly).getByLabelText("Weekly goal (miles)"), { target: { value: "-3" } });
    fireEvent.click(within(weekly).getByText("Save"));
    await screen.findByText(/up to 500 miles/);
    expect(api.writes()).toHaveLength(0);

    fireEvent.change(within(weekly).getByLabelText("Weekly goal (miles)"), { target: { value: "15" } });
    fireEvent.click(within(weekly).getByText("Save"));
    await waitFor(() => expect(api.writes()).toEqual([{ method: "PATCH", path: "/activities/act-running", body: { settings: { weekly_goal_miles: 15 } } }]));
    await screen.findByText("Weekly goal set to 15 mi.");

    fireEvent.click(await within(weekly).findByText(/weekly goal$/));
    fireEvent.change(within(weekly).getByLabelText("Weekly goal (miles)"), { target: { value: "" } });
    fireEvent.click(within(weekly).getByText("Save"));
    await waitFor(() => expect(api.writes()[1]?.body).toEqual({ settings: { weekly_goal_miles: null } }));
  });

  it("hikes get records and weekly mileage but no pace", async () => {
    setup("hiking", null, [outing("hiking", "h", 3, 7.4, 215, "Bear Peak")]);
    const records = await screen.findByRole("region", { name: "Records" });
    expect(row(records, "Longest hike")).toContain("7.40 mi");
    expect(row(records, "Biggest month")).toContain("1 hike");
    expect(records.textContent).not.toContain("Best pace");
    expect(screen.queryByRole("region", { name: "Pace" })).toBeNull();
  });

  it("shows nothing extra when there are no outings", async () => {
    setup("running", null, []);
    await screen.findByText("No runs found.");
    expect(screen.queryByRole("region", { name: "Records" })).toBeNull();
  });
});
