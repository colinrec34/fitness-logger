import { fireEvent, render, screen } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { MemoryRouter } from "react-router-dom";
import { describe, expect, it, vi } from "vitest";
import { format } from "date-fns";

import { installFakeApi } from "../test/fakeApi";
import type { FakeActivity, FakeLog } from "../test/fakeApi";
import { dayKey } from "../lib/trends";

const authState = vi.hoisted(() => ({ activities: [] as unknown[] }));
vi.mock("../context/AuthContext", () => ({ useAuth: () => authState }));

import Trends from "./Trends";

const activity = (slug: string, name: string, row: number): FakeActivity => ({
  id: `act-${slug}`,
  slug,
  display_name: name,
  placement_row: row,
  placement_col: 0,
  is_active: true,
  settings: null,
});
const daysAgo = (n: number, hour = 12) => {
  const d = new Date();
  d.setHours(hour, 0, 0, 0);
  d.setDate(d.getDate() - n);
  return d;
};
let id = 0;
const log = (slug: string, ago: number, hour = 12): FakeLog => ({
  id: `log-${id++}`,
  user_id: "u1",
  activity_id: `act-${slug}`,
  datetime: daysAgo(ago, hour).toISOString(),
  location_id: null,
  data: {},
});

function setup(logs: FakeLog[], adherence?: unknown) {
  const activities = [activity("weight", "Weight", 0), activity("lifting", "Lifting", 1), activity("running", "Running", 2)];
  authState.activities = activities;
  installFakeApi({ logs, activities, adherence });
  render(
    <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>
      <MemoryRouter>
        <Trends />
      </MemoryRouter>
    </QueryClientProvider>
  );
}
const stat = (label: string) => screen.getByText(label).parentElement!.textContent;

describe("Trends page", () => {
  it("counts workouts and active days, leaving weight logs out", async () => {
    setup([log("lifting", 1, 8), log("running", 1, 18), log("lifting", 3), log("weight", 1), log("weight", 2), log("lifting", 500)]);
    await screen.findByText("Workout calendar");
    expect(stat("Workouts")).toContain("3");
    expect(stat("Active days")).toContain("2");

    // The day with two sessions names both activities; a weight-only day is empty.
    const label = (ago: number, what: string) => `${format(daysAgo(ago), "EEE, MMM d, yyyy")}: ${what}`;
    const busy = screen.getByRole("img", { name: label(1, "Lifting, Running") });
    expect(busy.getAttribute("style")).toContain("rgb(51, 140, 237)"); // two-session step
    // The day with only a weight log counts as empty.
    expect(screen.getByRole("img", { name: label(2, "no workouts") }).getAttribute("style")).toContain("rgb(51, 65, 85)");
    fireEvent.mouseEnter(busy);
    expect(screen.getAllByText(/: Lifting, Running$/).length).toBeGreaterThan(0);
  });

  it("switches the volume chart between weeks and months", async () => {
    setup([log("lifting", 1)]);
    await screen.findByText("Sessions per week");
    fireEvent.click(screen.getByRole("button", { name: "12 months" }));
    expect(screen.getByText("Sessions per month")).toBeTruthy();
    expect(screen.getByRole("button", { name: "12 months" }).getAttribute("aria-pressed")).toBe("true");
  });

  it("points to Settings when there is no schedule, and shows empty states with no logs", async () => {
    setup([]);
    expect(await screen.findByText("No workouts logged in the past year.")).toBeTruthy();
    expect(screen.getByText("No workouts logged in this period.")).toBeTruthy();
    expect(await screen.findByText("Plan your week in Settings")).toBeTruthy();
    expect(stat("Current streak")).toContain("—");
  });

  it("summarises schedule adherence and streaks", async () => {
    const day = (ago: number, status: string) => ({ date: dayKey(daysAgo(ago)), weekday: 1, planned: "any", done: [], status });
    setup([log("lifting", 1)], {
      timezone: "UTC",
      today: dayKey(new Date()),
      days: [day(30, "met"), day(29, "missed"), day(28, "swapped"), day(27, "rest"), day(0, "pending")],
      currentStreak: 4,
      bestStreak: 9,
    });
    expect(await screen.findByText(/Planned workout days kept each week: 2 of 3 \(67%\)/)).toBeTruthy();
    expect(stat("Current streak")).toContain("4");
    expect(stat("Current streak")).toContain("best 9");
  });
});
