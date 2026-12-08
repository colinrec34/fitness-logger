import { describe, expect, it } from "vitest";
import { formatDuration, formatPace, metersToMiles } from "./format";
import { metersToFeet } from "./units";
import { toDatetimeLocal } from "./datetimeLocal";

describe("format helpers", () => {
  it("formats durations with and without hours", () => {
    expect(formatDuration(309)).toBe("5m 09s");
    expect(formatDuration(3909)).toBe("1h 05m 09s");
    expect(formatDuration(0)).toBe("0m 00s");
  });

  it("formats pace per mile and handles missing inputs", () => {
    expect(formatPace(510, 1)).toBe("8:30 / mi");
    // 59.6s of remainder must roll over, not print "7:60".
    expect(formatPace(479.6, 1)).toBe("8:00 / mi");
    expect(formatPace(600, 0)).toBe("Pace N/A");
    expect(formatPace(undefined, 3)).toBe("Pace N/A");
  });

  it("converts units", () => {
    expect(metersToMiles(1609.34)).toBeCloseTo(1);
    expect(metersToFeet(100)).toBeCloseTo(328.084);
  });

  it("formats an instant for a datetime-local input in local time", () => {
    const d = new Date(2026, 2, 5, 7, 4, 59);
    expect(toDatetimeLocal(d)).toBe("2026-03-05T07:04");
    expect(toDatetimeLocal(d.toISOString())).toBe("2026-03-05T07:04");
  });
});
