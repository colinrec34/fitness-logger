// Renders the real activity pages and cards against an in-memory API, with
// only Leaflet and the auth context stubbed.
import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { MemoryRouter } from "react-router-dom";
import { beforeEach, describe, expect, it, vi } from "vitest";
import type { ReactNode } from "react";

import { installFakeApi } from "../../test/fakeApi";
import type { FakeLocation, FakeLog } from "../../test/fakeApi";

vi.mock("react-leaflet", async () => (await import("../../test/leafletMock")).leafletMock);
vi.mock("../../context/AuthContext", () => ({
  useActivityId: (slug: string) => `act-${slug}`,
  useAuth: () => ({ activities: [], refreshActivities: async () => {} }),
}));

import { activityCards, activityPages } from "./registry";

function renderWithQuery(ui: ReactNode) {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(
    <QueryClientProvider client={client}>
      <MemoryRouter>{ui}</MemoryRouter>
    </QueryClientProvider>
  );
}

const today = new Date();
today.setHours(10, 30, 0, 0);
const lastWeek = new Date(today.getTime() - 7 * 86400000);

const court: FakeLocation = { id: "loc-court", user_id: "u1", activity_id: "act-basketball", name: "Rec Center", lat: 39.7, lon: -105 };
const log = (over: Partial<FakeLog>): FakeLog => ({
  id: "log-1",
  user_id: "u1",
  activity_id: "act-basketball",
  datetime: today.toISOString(),
  location_id: court.id,
  data: {},
  ...over,
});

const field = (label: string) => screen.getByText(label, { selector: "label" }).parentElement!.querySelector("input, select, textarea")!;
// A row of the statistics card: "<label>: <value>".
const statRow = (label: string) =>
  screen.getByText((_, el) => el?.tagName === "LI" && !!el.textContent?.startsWith(`${label}:`)).textContent;
// Golf's score input sits under a header row holding its label and the scorecard toggle.
const scoreInput = () =>
  screen.getByText("Score", { selector: "label" }).parentElement!.parentElement!.querySelector("input") as HTMLInputElement;

describe("session page (basketball)", () => {
  let api: ReturnType<typeof installFakeApi>;
  beforeEach(() => {
    api = installFakeApi({
      locations: [court],
      logs: [
        log({ data: { duration_min: 45, games: 3, players: 8, notes: "good run" } }),
        log({ id: "log-old", datetime: lastWeek.toISOString(), data: { duration_min: 60, games: 5, players: 10 } }),
      ],
    });
  });

  it("repeats the last session's place and numbers into a fresh form", async () => {
    // Only an older session: one today would open for editing instead.
    api = installFakeApi({
      locations: [court],
      logs: [log({ id: "log-old", datetime: lastWeek.toISOString(), data: { duration_min: 60, games: 5, players: 10, notes: "old notes" } })],
    });
    const Page = activityPages.basketball;
    renderWithQuery(<Page />);
    fireEvent.click(await screen.findByText(/Repeat last session/));
    await waitFor(() => expect((field("Duration (minutes)") as HTMLInputElement).value).toBe("60"));
    expect((field("Games") as HTMLInputElement).value).toBe("5");
    expect((field("Location") as HTMLSelectElement).value).toBe(court.id);
    // Notes aren't carried over, and nothing is saved until the user does.
    expect((field("Notes") as HTMLTextAreaElement).value).toBe("");
    expect(api.writes()).toHaveLength(0);
  });

  it("lists history with location names and loads today's session for editing", async () => {
    const Page = activityPages.basketball;
    renderWithQuery(<Page />);

    expect(await screen.findByText("45 min · 3 games · 8 players")).toBeTruthy();
    expect(screen.getByText("60 min · 5 games · 10 players")).toBeTruthy();
    expect(screen.getAllByText(/Rec Center/).length).toBeGreaterThan(0);

    // Today's log is loaded into the form, including its location.
    await screen.findByText(/Editing the entry from/);
    expect((field("Games") as HTMLInputElement).value).toBe("3");
    expect((field("Location") as HTMLSelectElement).value).toBe("loc-court");
    expect((field("Notes") as HTMLTextAreaElement).value).toBe("good run");
    expect(statRow("Total games")).toBe("Total games: 8");
  });

  it("saving an edit updates the log in place rather than adding one", async () => {
    const Page = activityPages.basketball;
    renderWithQuery(<Page />);
    await screen.findByText(/Editing the entry from/);

    fireEvent.change(field("Games"), { target: { value: "7" } });
    fireEvent.click(screen.getByRole("button", { name: "Update Session" }));

    expect(await screen.findByText("45 min · 7 games · 8 players")).toBeTruthy();
    expect(api.writes()).toEqual([
      {
        method: "PATCH",
        path: "/logs/log-1",
        body: { location_id: "loc-court", data: { duration_min: 45, games: 7, players: 8, notes: "good run" } },
      },
    ]);
    expect(api.logs).toHaveLength(2);
  });

  it("logs a second session the same day via 'Log a new one instead'", async () => {
    const Page = activityPages.basketball;
    renderWithQuery(<Page />);
    await screen.findByText(/Editing the entry from/);

    fireEvent.click(screen.getByRole("button", { name: "Log a new one instead" }));
    expect(screen.queryByText(/Editing the entry from/)).toBeNull();
    // Fresh form values, location kept.
    expect((field("Duration (minutes)") as HTMLInputElement).value).toBe("60");
    expect((field("Location") as HTMLSelectElement).value).toBe("loc-court");

    const later = new Date(today);
    later.setHours(19, 0);
    const pad = (n: number) => String(n).padStart(2, "0");
    const local = `${later.getFullYear()}-${pad(later.getMonth() + 1)}-${pad(later.getDate())}T19:00`;
    fireEvent.change(field("Date"), { target: { value: local } });
    fireEvent.change(field("Games"), { target: { value: "2" } });
    fireEvent.click(screen.getByRole("button", { name: "Save Session" }));

    await waitFor(() => expect(api.logs).toHaveLength(3));
    expect(api.writes()[0]).toMatchObject({ method: "POST", path: "/logs", body: { activity_id: "act-basketball", location_id: "loc-court" } });
  });

  it("refuses to save without a location", async () => {
    api.logs.length = 0;
    const Page = activityPages.basketball;
    renderWithQuery(<Page />);
    await screen.findByText("No sessions logged yet.");
    fireEvent.click(screen.getByRole("button", { name: "Save Session" }));
    await waitFor(() => expect(api.calls.some((c) => c.path === "/locations")).toBe(true));
    expect(api.writes()).toHaveLength(0);
  });

  it("deletes a session from the history list", async () => {
    vi.spyOn(window, "confirm").mockReturnValue(true);
    const Page = activityPages.basketball;
    renderWithQuery(<Page />);
    const row = (await screen.findByText("60 min · 5 games · 10 players")).closest("li")!;
    fireEvent.click(within(row).getByRole("button", { name: "Delete" }));
    await waitFor(() => expect(screen.queryByText("60 min · 5 games · 10 players")).toBeNull());
    expect(api.writes()).toEqual([{ method: "DELETE", path: "/logs/log-old", body: undefined }]);
  });
});

describe("golf page", () => {
  const course: FakeLocation = {
    id: "loc-course",
    user_id: "u1",
    activity_id: "act-golfing",
    name: "Muni",
    lat: 39.7,
    lon: -105,
    data: { holes: 3, pars: [4, 3, 5] },
  };
  const shot = { lat: 1, lon: 2, takenAt: "2026-01-01T00:00:00Z" };

  it("keeps the score equal to the scorecard and saves hole scores with existing shots", async () => {
    const api = installFakeApi({
      locations: [course],
      logs: [
        log({
          id: "round-1",
          activity_id: "act-golfing",
          location_id: course.id,
          data: {
            holes: 3,
            score: 13,
            players: 2,
            notes: "",
            holeScores: [
              { hole: 1, par: 4, strokes: 5, shots: [shot] },
              { hole: 2, par: 3, strokes: 3 },
              { hole: 3, par: 5, strokes: 5 },
            ],
          },
        }),
      ],
    });
    const Page = activityPages.golfing;
    renderWithQuery(<Page />);
    await screen.findByText(/Editing the entry from/);

    // The stored scorecard opens with the round, and locks the total.
    await screen.findByText("Hide scorecard");
    expect(scoreInput().disabled).toBe(true);
    expect(screen.getByText(/Total: 13 \(\+1 vs par\)/)).toBeTruthy();

    const strokeInputs = screen.getByText("Your score per hole").parentElement!.querySelectorAll("input");
    expect(strokeInputs).toHaveLength(3);
    fireEvent.change(strokeInputs[1], { target: { value: "6" } });
    await screen.findByText(/Total: 16 \(\+4 vs par\)/);
    await waitFor(() => expect(scoreInput().value).toBe("16"));

    fireEvent.click(screen.getByRole("button", { name: "Update Session" }));
    await waitFor(() => expect(api.writes()).toHaveLength(1));
    const saved = api.writes()[0].body as { data: { score: number; holeScores: unknown[] } };
    expect(saved.data.score).toBe(16);
    expect(saved.data.holeScores).toEqual([
      { hole: 1, par: 4, strokes: 5, shots: [shot] },
      { hole: 2, par: 3, strokes: 6 },
      { hole: 3, par: 5, strokes: 5 },
    ]);
  });

  it("fills holes from the chosen course and opens a scorecard with its pars", async () => {
    installFakeApi({ locations: [course], logs: [] });
    const Page = activityPages.golfing;
    renderWithQuery(<Page />);
    await screen.findByText("No sessions logged yet.");
    await screen.findByText("Muni");

    fireEvent.change(field("Holes"), { target: { value: "0" } });
    fireEvent.change(field("Location"), { target: { value: course.id } });
    await waitFor(() => expect((field("Holes") as HTMLInputElement).value).toBe("3"));
    expect(screen.getByText("Edit course info")).toBeTruthy();

    fireEvent.click(screen.getByText("Enter scorecard by hole"));
    const parInputs = screen.getByText("Par per hole").parentElement!.querySelectorAll("input");
    expect([...parInputs].map((i) => i.value)).toEqual(["4", "3", "5"]);
    await screen.findByText(/Total: 12 \(\+0 vs par\)/);
  });
});

describe("route page and cards", () => {
  it("shows runs with distance, elevation in feet, time and pace", async () => {
    installFakeApi({
      logs: [
        log({
          id: "run-1",
          activity_id: "act-running",
          location_id: null,
          data: { name: "Morning Run", distance: 8046.7, moving_time: 2550, total_elevation_gain: 100, map: { summary_polyline: "_p~iF~ps|U_ulLnnqC_mqNvxq`@" } },
        }),
      ],
    });
    const Page = activityPages.running;
    renderWithQuery(<Page />);
    expect(await screen.findByText(/Morning Run —/)).toBeTruthy();
    expect(screen.getByText("5.00 mi · 328 ft · 42m 30s · 8:30 / mi")).toBeTruthy();
    expect(statRow("Total Elevation Gain")).toBe("Total Elevation Gain: 328 ft");
  });

  it("cards show an empty state instead of loading forever when there are no logs", async () => {
    installFakeApi();
    const RunCard = activityCards.running;
    const TennisCard = activityCards.tennis;
    renderWithQuery(
      <>
        <RunCard />
        <TennisCard />
      </>
    );
    expect(await screen.findByText("No runs recorded yet.")).toBeTruthy();
    expect(await screen.findByText("No sessions logged yet.")).toBeTruthy();
  });

  it("a session card shows the latest session's place and numbers", async () => {
    installFakeApi({ locations: [court], logs: [log({ data: { duration_min: 45, games: 3, players: 8 } })] });
    const Card = activityCards.basketball;
    renderWithQuery(<Card />);
    expect(await screen.findByText(/🏀 Rec Center/)).toBeTruthy();
    expect(screen.getByText("Duration:").parentElement!.textContent).toContain("45 min");
  });
});
