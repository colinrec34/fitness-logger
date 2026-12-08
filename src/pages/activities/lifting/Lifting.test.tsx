// The lifting page and card against the in-memory API. The auth context is
// stubbed with a mutable activity list so saving the lift list round-trips.
import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { MemoryRouter } from "react-router-dom";
import { beforeEach, describe, expect, it, vi } from "vitest";
import type { ReactNode } from "react";

import { installFakeApi } from "../../../test/fakeApi";
import type { FakeActivity, FakeLog } from "../../../test/fakeApi";

const authState = vi.hoisted(() => ({ activities: [] as unknown[], refreshActivities: async () => {} }));
vi.mock("../../../context/AuthContext", () => ({
  useActivityId: (slug: string) => `act-${slug}`,
  useAuth: () => authState,
}));

import Toaster from "../../../components/Toaster";
import Lifting from "./Lifting";
import LiftingHomeCard from "./LiftingHomeCard";

function renderWithQuery(ui: ReactNode) {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(
    <QueryClientProvider client={client}>
      <Toaster />
      <MemoryRouter>{ui}</MemoryRouter>
    </QueryClientProvider>
  );
}

const daysAgo = (n: number) => {
  const d = new Date();
  d.setHours(10, 30, 0, 0);
  d.setDate(d.getDate() - n);
  return d.toISOString();
};
const session = (id: string, ago: number, data: Record<string, unknown>): FakeLog => ({
  id,
  user_id: "u1",
  activity_id: "act-lifting",
  datetime: daysAgo(ago),
  location_id: null,
  data,
});
const sets = (weight: number, reps: number, n = 1) => ({ warmup: [{ reps: 5, weight: 45, sets: 2 }], work: [{ reps, weight, sets: n }] });

// The entry card for a lift (the charts repeat the lift names as headings).
const card = (name: string) => screen.getByRole("button", { name: new RegExp(`^(Log|Skip) ${name}$`) }).closest("div.p-4") as HTMLElement;
const value = (label: string) => (screen.getByLabelText(label) as HTMLInputElement).value;

let lifting: FakeActivity;
function setup(logs: FakeLog[], settings: Record<string, unknown> | null = null) {
  lifting = { id: "act-lifting", slug: "lifting", display_name: "Lifting", placement_row: 0, placement_col: 0, is_active: true, settings };
  const api = installFakeApi({ logs, activities: [lifting] });
  authState.activities = api.activities;
  return api;
}

describe("lifting page", () => {
  beforeEach(() => {
    authState.activities = [];
  });

  it("starts every lift collapsed, showing what was done last time", async () => {
    setup([
      session("old", 9, { squat: sets(220, 5, 3), bench: sets(150, 5, 3) }),
      session("new", 2, { squat: sets(225, 5, 3), pullups: [{ reps: 8, sets: 1 }, { reps: 8, sets: 1 }] }),
    ]);
    renderWithQuery(<Lifting />);

    await waitFor(() => expect(within(card("Back Squat")).getByText(/^Last: 225 × 5 × 3/)).toBeTruthy());
    expect(within(card("Bench Press")).getByText(/^Last: 150 × 5 × 3/)).toBeTruthy();
    expect(within(card("Pull-ups")).getByText(/^Last: 8 × 2/)).toBeTruthy();
    expect(within(card("Deadlift")).getByText("Not logged yet")).toBeTruthy();
    expect(screen.queryByLabelText("Back Squat working set 1 weight")).toBeNull();
    // History lists only the lifts each session included.
    expect(screen.getByText("Back Squat: 225 lbs · Pull-ups: 16 reps")).toBeTruthy();
  });

  it("opens a lift prefilled from the last session and saves only the lifts chosen", async () => {
    const api = setup([session("prev", 2, { squat: sets(225, 5, 3), bench: sets(150, 5, 3) })]);
    renderWithQuery(<Lifting />);
    await waitFor(() => expect(within(card("Back Squat")).getByText(/^Last: 225/)).toBeTruthy());

    fireEvent.click(screen.getByRole("button", { name: "Log Back Squat" }));
    expect(value("Back Squat working set 1 weight")).toBe("225");
    expect(value("Back Squat working set 1 sets")).toBe("3");
    expect(value("Back Squat warm-up set 1 weight")).toBe("45");

    fireEvent.change(screen.getByLabelText("Back Squat working set 1 weight"), { target: { value: "230" } });
    // Add a back-off set (copies the row above) and change it.
    fireEvent.click(within(card("Back Squat")).getByRole("button", { name: "+ Add working set" }));
    fireEvent.change(screen.getByLabelText("Back Squat working set 2 weight"), { target: { value: "205" } });
    fireEvent.change(screen.getByLabelText("Back Squat working set 2 sets"), { target: { value: "1" } });
    fireEvent.click(screen.getByRole("button", { name: "Save Session" }));

    await waitFor(() => expect(api.writes()).toHaveLength(1));
    const saved = api.writes()[0];
    expect(saved).toMatchObject({ method: "POST", path: "/logs" });
    expect((saved.body as { data: unknown }).data).toEqual({
      squat: {
        warmup: [{ reps: 5, weight: 45, sets: 2 }],
        work: [
          { reps: 5, weight: 230, sets: 3 },
          { reps: 5, weight: 205, sets: 1 },
        ],
      },
      notes: "",
    });
    // New best is called out.
    expect(await screen.findByText(/New record: Back Squat 230 lbs/)).toBeTruthy();
  });

  it("removes a set row", async () => {
    setup([session("prev", 2, { squat: { warmup: [], work: [{ reps: 5, weight: 225, sets: 1 }, { reps: 3, weight: 235, sets: 1 }] } })]);
    renderWithQuery(<Lifting />);
    await waitFor(() => expect(within(card("Back Squat")).getByText(/^Last: 225 × 5, 235 × 3/)).toBeTruthy());
    fireEvent.click(screen.getByRole("button", { name: "Log Back Squat" }));
    fireEvent.click(screen.getByRole("button", { name: "Remove Back Squat working set 1" }));
    expect(value("Back Squat working set 1 weight")).toBe("235");
    expect(screen.queryByLabelText("Back Squat working set 2 weight")).toBeNull();
  });

  it("won't save with no lift chosen or a working set left without a weight", async () => {
    const api = setup([]);
    renderWithQuery(<Lifting />);
    await screen.findByText("No sessions logged yet.");
    fireEvent.click(screen.getByRole("button", { name: "Save Session" }));
    fireEvent.click(screen.getByRole("button", { name: "Log Deadlift" }));
    fireEvent.click(screen.getByRole("button", { name: "Save Session" }));
    await waitFor(() => expect(api.calls.length).toBeGreaterThan(0));
    expect(api.writes()).toHaveLength(0);
  });

  it("editing a session keeps lifts that are no longer on the page and rewrites the legacy clean key", async () => {
    const api = setup(
      [session("today", 0, { squat: sets(225, 5, 3), power: sets(135, 3, 5), x_dips: [{ reps: 12, sets: 3 }], notes: "ok" })],
      // The user's list no longer includes dips.
      {
        lifts: [
          { key: "squat", name: "Squat", kind: "weighted" },
          { key: "clean", name: "Power Clean", kind: "weighted" },
          { key: "bench", name: "Bench", kind: "weighted" },
        ],
      }
    );
    renderWithQuery(<Lifting />);
    await screen.findByText(/Editing the entry from/);

    // Lifts in the session are open with its numbers; others stay collapsed.
    expect(value("Squat working set 1 weight")).toBe("225");
    expect(value("Power Clean working set 1 weight")).toBe("135");
    expect(screen.queryByLabelText("Bench working set 1 weight")).toBeNull();

    fireEvent.change(screen.getByLabelText("Squat working set 1 weight"), { target: { value: "230" } });
    fireEvent.click(screen.getByRole("button", { name: "Update Session" }));
    await waitFor(() => expect(api.writes()).toHaveLength(1));
    expect(api.writes()[0]).toMatchObject({ method: "PATCH", path: "/logs/today" });
    expect((api.writes()[0].body as { data: unknown }).data).toEqual({
      squat: { warmup: [{ reps: 5, weight: 45, sets: 2 }], work: [{ reps: 5, weight: 230, sets: 3 }] },
      clean: { warmup: [{ reps: 5, weight: 45, sets: 2 }], work: [{ reps: 3, weight: 135, sets: 5 }] },
      x_dips: [{ reps: 12, sets: 3 }],
      notes: "ok",
    });
  });

  it("skipping a lift while editing removes it from that session", async () => {
    const api = setup([session("today", 0, { squat: sets(225, 5, 3), bench: sets(150, 5, 3) })]);
    renderWithQuery(<Lifting />);
    await screen.findByText(/Editing the entry from/);
    fireEvent.click(screen.getByRole("button", { name: "Skip Bench Press" }));
    fireEvent.click(screen.getByRole("button", { name: "Update Session" }));
    await waitFor(() => expect(api.writes()).toHaveLength(1));
    expect(Object.keys((api.writes()[0].body as { data: object }).data).sort()).toEqual(["notes", "squat"]);
  });

  it("adds a custom lift and removes a built-in one through Edit lifts", async () => {
    const api = setup([]);
    authState.refreshActivities = async () => {
      authState.activities = [...api.activities];
    };
    renderWithQuery(<Lifting />);
    await screen.findByText("No sessions logged yet.");

    fireEvent.click(screen.getByRole("button", { name: "Edit lifts" }));
    fireEvent.click(screen.getByRole("button", { name: "Remove Power Clean" }));
    fireEvent.change(screen.getByLabelText("New lift name"), { target: { value: "Dips" } });
    fireEvent.change(screen.getByLabelText("New lift type"), { target: { value: "bodyweight" } });
    fireEvent.click(screen.getByRole("button", { name: "Add lift" }));
    fireEvent.change(screen.getByLabelText("Goal for Dips"), { target: { value: "50" } });
    fireEvent.click(screen.getByRole("button", { name: "Save lifts" }));

    await waitFor(() => expect(api.writes()).toHaveLength(1));
    const body = api.writes()[0].body as { settings: { lifts: { key: string; name: string; kind: string; goal?: number }[] } };
    expect(api.writes()[0]).toMatchObject({ method: "PATCH", path: "/activities/act-lifting" });
    expect(body.settings.lifts.map((l) => l.key)).toEqual(["squat", "bench", "deadlift", "pullups", "overhead", "x_dips"]);
    expect(body.settings.lifts[5]).toEqual({ key: "x_dips", name: "Dips", kind: "bodyweight", goal: 50 });
  });
});

describe("lifting home card", () => {
  it("shows the latest session like any other activity card: the lifts done and their working sets", async () => {
    setup([
      session("a", 9, { squat: sets(235, 3), bench: sets(150, 5, 3) }),
      session("b", 2, { squat: sets(225, 5, 3), pullups: [{ reps: 8, sets: 3 }], notes: "Felt strong" }),
    ]);
    renderWithQuery(<LiftingHomeCard />);
    expect((await screen.findByText("Back Squat:")).closest("li")!.textContent).toBe("Back Squat: 225 × 5 × 3 lbs");
    expect(screen.getByText("Pull-ups:").closest("li")!.textContent).toBe("Pull-ups: 8 × 3 reps");
    // Bench was only in the older session, so it isn't on the card.
    expect(screen.queryByText("Bench Press:")).toBeNull();
    expect(screen.getByText("“Felt strong”")).toBeTruthy();
    expect(screen.getByRole("link", { name: /Last Lifting Session/ }).getAttribute("href")).toBe("/lifting");
  });

  it("shows an empty state with no sessions", async () => {
    setup([]);
    renderWithQuery(<LiftingHomeCard />);
    expect(await screen.findByText("No sessions logged yet.")).toBeTruthy();
  });
});
