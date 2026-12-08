// The Settings activity manager against the in-memory API, inside the real
// AuthProvider (so the list it shows is the one the navbar and routes use).
import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { installFakeApi } from "../test/fakeApi";
import type { FakeActivity } from "../test/fakeApi";
import { AuthProvider } from "../context/AuthContext";
import ManageActivities from "./ManageActivities";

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

function setup(activities: FakeActivity[]) {
  const api = installFakeApi({ activities });
  const onChanged = vi.fn();
  render(
    <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>
      <AuthProvider>
        <ManageActivities onChanged={onChanged} />
      </AuthProvider>
    </QueryClientProvider>
  );
  return { api, onChanged };
}

const names = () => screen.getAllByRole("listitem").map((li) => li.querySelector("span")?.textContent);
const row = (name: string) => screen.getByText(name, { selector: "span" }).closest("li")!;

describe("ManageActivities", () => {
  beforeEach(() => {
    // AuthProvider only loads activities for a restored session.
    localStorage.setItem("fl_token", "t");
  });

  it("lists activities in order and offers only the types not yet added", async () => {
    setup([activity("lifting", "Lifting", 1), activity("weight", "Weight", 0)]);
    await screen.findByText("Weight", { selector: "span" });
    expect(names()).toEqual(["Weight", "Lifting"]);
    expect(await screen.findByRole("button", { name: "+ Tennis" })).toBeTruthy();
    expect(screen.getByRole("button", { name: "+ Running *" })).toBeTruthy();
    expect(screen.queryByRole("button", { name: "+ Weight" })).toBeNull();
  });

  it("adds an activity to the end of the list", async () => {
    const { api, onChanged } = setup([activity("weight", "Weight", 0)]);
    fireEvent.click(await screen.findByRole("button", { name: "+ Tennis" }));
    await screen.findByText("Tennis", { selector: "span" });
    expect(names()).toEqual(["Weight", "Tennis"]);
    expect(api.writes()).toEqual([{ method: "POST", path: "/activities", body: { slug: "tennis" } }]);
    expect(screen.queryByRole("button", { name: "+ Tennis" })).toBeNull();
    expect(onChanged).toHaveBeenCalled();
  });

  it("moves an activity and saves the whole order", async () => {
    const { api } = setup([activity("weight", "Weight", 0), activity("lifting", "Lifting", 1)]);
    fireEvent.click(await screen.findByRole("button", { name: "Move Lifting up" }));
    await waitFor(() => expect(api.writes()).toHaveLength(1));
    expect(api.writes()[0]).toEqual({ method: "PUT", path: "/activities/order", body: { slugs: ["lifting", "weight"] } });
    await waitFor(() => expect(names()).toEqual(["Lifting", "Weight"]));
  });

  it("renames an activity, trimming the name", async () => {
    const { api } = setup([activity("tennis", "Tennis", 0)]);
    await screen.findByText("Tennis", { selector: "span" });
    fireEvent.click(screen.getByRole("button", { name: "Rename" }));
    fireEvent.change(screen.getByLabelText("New name for Tennis"), { target: { value: "  Pickleball " } });
    fireEvent.click(screen.getByRole("button", { name: "Save" }));
    await screen.findByText("Pickleball", { selector: "span" });
    expect(api.writes()).toEqual([{ method: "PATCH", path: "/activities/act-tennis", body: { display_name: "Pickleball" } }]);
  });

  it("hides an activity without removing it", async () => {
    const { api } = setup([activity("tennis", "Tennis", 0)]);
    await screen.findByText("Tennis", { selector: "span" });
    fireEvent.click(within(row("Tennis")).getByLabelText("Show in navbar and dashboard"));
    await screen.findByText("Tennis (hidden)");
    expect(api.writes()[0].body).toEqual({ is_active: false });
    expect(api.activities).toHaveLength(1);
  });

  it("shows weight as not a workout by default and saves an override", async () => {
    const { api, onChanged } = setup([activity("weight", "Weight", 0), activity("lifting", "Lifting", 1)]);
    await screen.findByText("Weight", { selector: "span" });
    const weightBox = within(row("Weight")).getByLabelText("Counts as a workout") as HTMLInputElement;
    expect(weightBox.checked).toBe(false);
    expect((within(row("Lifting")).getByLabelText("Counts as a workout") as HTMLInputElement).checked).toBe(true);

    fireEvent.click(weightBox);
    await waitFor(() => expect(api.writes()).toHaveLength(1));
    expect(api.writes()[0]).toEqual({ method: "PATCH", path: "/activities/act-weight", body: { settings: { counts_as_workout: true } } });
    await waitFor(() =>
      expect((within(row("Weight")).getByLabelText("Counts as a workout") as HTMLInputElement).checked).toBe(true)
    );
    expect(onChanged).toHaveBeenCalled();
  });
});
