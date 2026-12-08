import { describe, expect, it } from "vitest";
import { weightSummary, weightTrend } from "./stats";

const DAY = 86400000;
const start = Date.parse("2026-01-01T12:00:00Z");
const at = (dayIndex: number, weight: number) => ({ datetime: new Date(start + dayIndex * DAY).toISOString(), weight });

describe("weight summary", () => {
  it("is null with no weigh-ins", () => {
    expect(weightSummary(weightTrend([]))).toBeNull();
  });

  it("reports the latest weigh-in, its 7-day average, and change against earlier averages", () => {
    // 200 lbs for days 0-9, then 190 lbs for days 91-100 (given out of order).
    const weighIns = [...Array.from({ length: 10 }, (_, i) => at(91 + i, 190)), ...Array.from({ length: 10 }, (_, i) => at(i, 200))];
    const summary = weightSummary(weightTrend(weighIns))!;
    expect(summary.current).toBe(190);
    expect(summary.currentDate).toBe(at(100, 0).datetime);
    expect(summary.average).toBe(190);
    // 90 days before day 100 is day 10: the last weigh-in at or before it is day 9 (avg 200).
    expect(summary.change90).toBe(-10);
    // 30 days before is day 70: still the day-9 weigh-in.
    expect(summary.change30).toBe(-10);
  });

  it("has no change figure when history doesn't reach back far enough", () => {
    const summary = weightSummary(weightTrend([at(0, 180), at(5, 181.26)]))!;
    expect(summary.current).toBe(181.3);
    expect(summary.change30).toBeNull();
    expect(summary.change90).toBeNull();
  });
});
