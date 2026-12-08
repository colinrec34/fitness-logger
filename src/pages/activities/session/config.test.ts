import { describe, expect, it } from "vitest";
import { averageVsPar, initialValues, sessionConfigs, valuesFromLog } from "./config";
import type { SessionData, SessionLog } from "./config";

const log = (data: SessionData): SessionLog => ({
  id: Math.random().toString(),
  user_id: "u",
  activity_id: "a",
  datetime: "2026-01-01T00:00:00Z",
  data,
});
const stat = (slug: string, logs: SessionLog[], label: string) =>
  sessionConfigs[slug].stats(logs).find((s) => s.label === label)?.value;

describe("session configs", () => {
  it("covers every session activity", () => {
    expect(Object.keys(sessionConfigs).sort()).toEqual(
      ["basketball", "golfing", "skiing", "snorkeling", "surfing", "tennis", "volleyball"].sort()
    );
  });

  it("builds initial values and reads them back from a log", () => {
    expect(initialValues(sessionConfigs.basketball)).toEqual({ duration_min: 60, games: 0, players: 0 });
    expect(initialValues(sessionConfigs.surfing)).toEqual({ board: "", height: "", duration: 0, waves: 0 });
    expect(valuesFromLog(sessionConfigs.surfing, { board: "Fish", waves: 7, notes: "fun" })).toEqual({
      board: "Fish",
      height: "",
      duration: 0,
      waves: 7,
    });
  });

  it("summarises sessions", () => {
    expect(sessionConfigs.tennis.summary({ duration_min: 90, sets: 3, players: 2 })).toBe("90 min · 3 sets · 2 players");
    expect(sessionConfigs.surfing.summary({ duration: 60, waves: 5, board: "Log" })).toBe("60 minutes · 5 waves · Log");
    expect(sessionConfigs.skiing.summary({ runs: 12, vertical: 15000, duration: 240 })).toContain("12 runs");
  });

  it("computes stats, tolerating missing fields and no logs", () => {
    const logs = [log({ duration_min: 60, games: 3, players: 6 }), log({ duration_min: 30, games: 1 })];
    expect(stat("basketball", logs, "Total games")).toBe(4);
    expect(stat("basketball", logs, "Total hours")).toBe("1.5");
    expect(stat("basketball", logs, "Average players")).toBe("3.0");
    expect(stat("basketball", [], "Average duration (min)")).toBe("0");
  });

  it("averages golf score against par only over rounds with a full scorecard", () => {
    const withCard = log({ holes: 2, score: 9, holeScores: [{ par: 4, strokes: 5 }, { par: 3, strokes: 4 }] });
    const noCard = log({ holes: 9, score: 45 });
    expect(averageVsPar([withCard, noCard])).toBe(2);
    expect(averageVsPar([noCard])).toBeNull();
    expect(stat("golfing", [withCard, noCard], "Avg Score vs Par")).toBe("+2.0");
    expect(stat("golfing", [noCard], "Avg Score vs Par")).toBeUndefined();
    expect(stat("golfing", [withCard, noCard], "9-hole sessions")).toBe(1);
  });
});
