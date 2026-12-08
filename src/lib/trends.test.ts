import { describe, expect, it } from "vitest";
import { dayKey, heatmapWeeks, movingAverage, volumeBuckets, weeklyAdherence, weekStart, windowStart } from "./trends";
import type { AdherenceDay } from "../api/schedule";

// Wednesday 10 June 2026, local time.
const today = new Date(2026, 5, 10, 15, 0);
const at = (y: number, m: number, d: number, h = 12) => new Date(y, m - 1, d, h).toISOString();
const entry = (slug: string, y: number, m: number, d: number, h = 12) => ({ slug, datetime: at(y, m, d, h) });

describe("calendar", () => {
  it("starts weeks on Monday", () => {
    expect(dayKey(weekStart(today))).toBe("2026-06-08");
    expect(dayKey(weekStart(new Date(2026, 5, 14)))).toBe("2026-06-08"); // Sunday
    expect(dayKey(weekStart(new Date(2026, 5, 8)))).toBe("2026-06-08"); // Monday
    expect(dayKey(windowStart(today, 2))).toBe("2026-06-01");
  });

  it("lays logs out by local day, ending with the current week", () => {
    const weeks = heatmapWeeks(
      [entry("lifting", 2026, 6, 1, 7), entry("running", 2026, 6, 1, 18), entry("lifting", 2026, 6, 10, 23), entry("golfing", 2026, 5, 20)],
      today,
      2
    );
    expect(weeks).toHaveLength(2);
    expect(weeks.every((w) => w.length === 7)).toBe(true);
    expect(weeks[0][0]).toMatchObject({ date: "2026-06-01", count: 2, slugs: ["lifting", "running"], future: false });
    expect(weeks[1][2]).toMatchObject({ date: "2026-06-10", count: 1, future: false });
    expect(weeks[1][3]).toMatchObject({ date: "2026-06-11", count: 0, future: true });
    // The May log is outside the window.
    expect(weeks.flat().reduce((n, c) => n + c.count, 0)).toBe(3);
  });
});

describe("volume", () => {
  const entries = [entry("lifting", 2026, 6, 8), entry("lifting", 2026, 6, 10), entry("running", 2026, 6, 2), entry("running", 2026, 4, 30), entry("golfing", 2025, 1, 1)];

  it("counts sessions per activity per week, keeping empty weeks", () => {
    const buckets = volumeBuckets(entries, "week", today, 3);
    expect(buckets.map((b) => dayKey(b.start))).toEqual(["2026-05-25", "2026-06-01", "2026-06-08"]);
    expect(buckets.map((b) => b.total)).toEqual([0, 1, 2]);
    expect(buckets[2].counts).toEqual({ lifting: 2 });
  });

  it("sums hours or miles instead, skipping entries without that amount", () => {
    const measured = [
      { ...entry("running", 2026, 6, 8), meters: 1609.34 * 3, seconds: 1800 },
      { ...entry("running", 2026, 6, 9), meters: 1609.34 * 2, seconds: 1200 },
      { ...entry("basketball", 2026, 6, 9), seconds: 3600 },
      entry("lifting", 2026, 6, 10),
    ];
    const miles = volumeBuckets(measured, "week", today, 1, "miles")[0];
    expect(miles.total).toBeCloseTo(5);
    expect(Object.keys(miles.counts)).toEqual(["running"]);
    const hours = volumeBuckets(measured, "week", today, 1, "hours")[0];
    expect(hours.total).toBeCloseTo(1 + 50 / 60);
    expect(hours.counts.basketball).toBeCloseTo(1);
    expect(hours.counts.lifting).toBeUndefined();
    expect(volumeBuckets(measured, "week", today, 1)[0].total).toBe(4);
  });

  it("counts per calendar month across a year boundary", () => {
    const jan = new Date(2026, 0, 15);
    const buckets = volumeBuckets([entry("lifting", 2025, 12, 31, 23), entry("lifting", 2026, 1, 1, 0)], "month", jan, 3);
    expect(buckets.map((b) => dayKey(b.start))).toEqual(["2025-11-01", "2025-12-01", "2026-01-01"]);
    expect(buckets.map((b) => b.total)).toEqual([0, 1, 1]);
  });
});

describe("weekly adherence", () => {
  const day = (date: string, status: AdherenceDay["status"]): AdherenceDay => ({ date, weekday: 1, planned: null, done: [], status });

  it("scores kept workout days out of those due, ignoring rest, pending and upcoming", () => {
    const weeks = weeklyAdherence([
      day("2026-06-01", "met"),
      day("2026-06-02", "missed"),
      day("2026-06-03", "swapped"),
      day("2026-06-04", "rest"),
      day("2026-06-05", "bonus"),
      day("2026-06-07", "missed"),
      day("2026-06-08", "met"),
      day("2026-06-10", "pending"),
      day("2026-06-11", "upcoming"),
    ]);
    expect(weeks).toEqual([
      { start: "2026-06-01", planned: 4, done: 2, bonus: 1, percent: 50 },
      { start: "2026-06-08", planned: 1, done: 1, bonus: 0, percent: 100 },
    ]);
  });

  it("leaves out weeks with nothing due", () => {
    expect(weeklyAdherence([day("2026-05-25", "unscheduled"), day("2026-06-01", "rest"), day("2026-06-08", "upcoming")])).toEqual([]);
  });
});

describe("moving average", () => {
  const DAY = 86400000;
  it("averages the trailing window by time, not by count", () => {
    const points = [
      { time: 0, value: 180 },
      { time: 1 * DAY, value: 182 },
      { time: 2 * DAY, value: 181 },
      // A gap: only this point and the one two days later fall in its window.
      { time: 20 * DAY, value: 170 },
      { time: 22 * DAY, value: 172 },
    ];
    expect(movingAverage(points, 7).map((p) => p.average)).toEqual([180, 181, 181, 170, 171]);
  });

  it("drops points exactly one window old and handles an empty list", () => {
    expect(movingAverage([{ time: 0, value: 100 }, { time: 7 * DAY, value: 200 }], 7).map((p) => p.average)).toEqual([100, 200]);
    expect(movingAverage([], 7)).toEqual([]);
  });
});
