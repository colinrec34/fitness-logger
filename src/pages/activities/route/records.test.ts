import { describe, expect, it } from "vitest";
import { paceOf, paceSeries, routeRecords, weeklyGoal, weeklyMiles } from "./records";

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

describe("pace, weeks and goals", () => {
  // Local-noon dates so week and month buckets don't depend on the time zone.
  const on = (id: string, y: number, m: number, d: number, miles: number, minutes: number, extra: Record<string, unknown> = {}) => ({
    id,
    datetime: new Date(y, m - 1, d, 12).toISOString(),
    data: { name: id, distance: miles * MILE, moving_time: minutes * 60, ...extra },
  });
  const KM = 1000 / MILE; // miles in a kilometre
  const logs = [
    on("short", 2026, 6, 1, 1, 7), // Mon: 7:00/mi, a mile only
    on("five", 2026, 6, 3, 5 * KM, 25, { average_heartrate: 150 }), // 5 km in 25:00 = 8:02.8/mi
    on("ten", 2026, 6, 6, 10 * KM, 48, { average_heartrate: 160 }), // 10 km in 48:00 = 7:43.5/mi
    on("gps", 2026, 6, 9, 4.96 * KM, 22), // measured just under 5 km: still counts
    on("may", 2026, 5, 20, 12, 120),
  ];
  const records = routeRecords(logs, new Date(2026, 5, 10));
  const fastest = Object.fromEntries(records.fastest.map((f) => [f.key, f.record]));

  it("finds the best whole-run pace among runs of at least each distance", () => {
    expect(fastest.mile).toMatchObject({ id: "short" });
    expect(fastest.mile!.value).toBeCloseTo(420);
    // The 4.96 km run (22:00) beats both the 5 km and the 10 km on pace.
    expect(fastest["5k"]).toMatchObject({ id: "gps" });
    expect(fastest["5k"]!.value).toBeCloseTo((22 * 60) / (4.96 * KM), 3);
    expect(fastest["10k"]).toMatchObject({ id: "ten" });
    expect(fastest["10k"]!.value).toBeCloseTo((48 * 60) / (10 * KM), 3);
    expect(fastest.half).toBeNull();
  });

  it("finds the biggest week and month and the average heart rate", () => {
    // The single 12-mile run (week of Mon 18 May) beats 1 mi + 5 km + 10 km (about 10.3 mi).
    expect(records.biggestWeek).toMatchObject({ start: "2026-05-18", count: 1 });
    expect(records.biggestWeek!.miles).toBeCloseTo(12);
    // But June as a whole (about 13.4 mi) beats May.
    expect(records.biggestMonth).toMatchObject({ start: "2026-06-01", count: 4 });
    expect(records.biggestMonth!.miles).toBeCloseTo(1 + 19.96 * KM);
    expect(records.averageHeartRate).toBe(155);
    expect(routeRecords([]).averageHeartRate).toBeNull();
    expect(routeRecords([]).biggestWeek).toBeNull();
  });

  it("buckets miles into weeks ending with the current one, keeping empty weeks", () => {
    const weeks = weeklyMiles(logs, new Date(2026, 5, 10), 4); // Wed 10 June
    expect(weeks.map((w) => [w.start.getMonth() + 1, w.start.getDate(), w.count])).toEqual([
      [5, 18, 1],
      [5, 25, 0],
      [6, 1, 3],
      [6, 8, 1],
    ]);
    expect(weeks[0].miles).toBeCloseTo(12);
    expect(weeks[3].miles).toBeCloseTo(4.96 * KM);
  });

  it("lists pace per run oldest first, skipping runs under a mile or without a time", () => {
    const series = paceSeries([...logs, on("tiny", 2026, 6, 2, 0.4, 3), { id: "untimed", datetime: new Date(2026, 5, 4, 12).toISOString(), data: { distance: 5000 } }]);
    expect(series.map((p) => p.id)).toEqual(["may", "short", "five", "ten", "gps"]);
    expect(series[0].pace).toBeCloseTo(600);
    expect(paceOf({ distance: 0, moving_time: 100 })).toBeNull();
    expect(paceOf(null)).toBeNull();
  });

  it("reads the weekly goal from settings", () => {
    expect(weeklyGoal({ weekly_goal_miles: 20 })).toBe(20);
    expect(weeklyGoal({ weekly_goal_miles: 0 })).toBeNull();
    expect(weeklyGoal({ weekly_goal_miles: "abc" })).toBeNull();
    expect(weeklyGoal(null)).toBeNull();
  });
});
