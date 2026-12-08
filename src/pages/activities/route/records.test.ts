import { describe, expect, it } from "vitest";
import { routeRecords } from "./records";

const MILE = 1609.34;
const run = (id: string, date: string, miles: number, minutes: number, gainM: number, name = "Run") => ({
  id,
  datetime: `${date}T12:00:00.000Z`,
  data: { name, distance: miles * MILE, moving_time: minutes * 60, total_elevation_gain: gainM },
});

describe("route records", () => {
  const logs = [run("a", "2025-06-01", 6, 54, 100), run("b", "2026-03-01", 3, 24, 300, "Hill Run"), run("c", "2026-04-01", 6, 50, 50)];
  const records = routeRecords(logs, new Date(2026, 5, 1));

  it("totals all time and the current year", () => {
    expect(records.allTime.count).toBe(3);
    expect(records.allTime.miles).toBeCloseTo(15);
    expect(records.allTime.seconds).toBe(128 * 60);
    expect(records.allTime.feet).toBeCloseTo(450 * 3.28084, 0);
    expect(records.thisYear.count).toBe(2);
    expect(records.thisYear.miles).toBeCloseTo(9);
  });

  it("finds the longest and the most climb; the earliest wins a tie", () => {
    expect(records.longest).toMatchObject({ id: "a" });
    expect(records.longest!.value).toBeCloseTo(6);
    expect(records.mostClimb).toMatchObject({ id: "b", name: "Hill Run" });
    expect(records.mostClimb!.value).toBeCloseTo(984.25, 1);
  });

  it("handles no logs and logs with missing numbers", () => {
    const empty = routeRecords([]);
    expect(empty.allTime).toEqual({ count: 0, miles: 0, feet: 0, seconds: 0 });
    expect(empty.longest).toBeNull();
    const sparse = routeRecords([{ id: "x", datetime: "2026-01-01T00:00:00Z", data: null }, { id: "y", datetime: "2026-01-02T00:00:00Z", data: { elapsed_time: 600 } }]);
    expect(sparse.allTime).toMatchObject({ count: 2, miles: 0, seconds: 600 });
    expect(sparse.longest).toBeNull();
    expect(sparse.mostClimb).toBeNull();
  });
});
