import { describe, expect, it } from "vitest";
import {
  DEFAULT_LIFTS,
  defaultForm,
  describeWork,
  estimateOneRepMax,
  formError,
  formFromSection,
  lastSection,
  liftHistory,
  liftRecords,
  liftSection,
  liftsFromSettings,
  newLiftKey,
  sectionToStore,
  sessionStats,
} from "./lifts";
import type { LiftDef } from "./lifts";
import type { LiftingLogData } from "./types";

const squat = DEFAULT_LIFTS.find((l) => l.key === "squat")!;
const clean = DEFAULT_LIFTS.find((l) => l.key === "clean")!;
const pullups = DEFAULT_LIFTS.find((l) => l.key === "pullups")!;
const work = (weight: number, reps: number, sets = 1) => ({ warmup: [], work: [{ reps, weight, sets }] });
const log = (id: string, day: string, data: LiftingLogData) => ({ id, datetime: `2026-01-${day}T12:00:00.000Z`, data });

describe("lift list", () => {
  it("falls back to the defaults when settings hold nothing usable", () => {
    expect(liftsFromSettings(null)).toBe(DEFAULT_LIFTS);
    expect(liftsFromSettings({ lifts: "nope" })).toBe(DEFAULT_LIFTS);
    expect(liftsFromSettings({ lifts: [{ key: "notes", name: "Bad", kind: "weighted" }] })).toBe(DEFAULT_LIFTS);
  });

  it("reads a saved list, dropping invalid and duplicate entries", () => {
    const lifts = liftsFromSettings({
      lifts: [
        { key: "bench", name: " Bench ", kind: "weighted", goal: 200 },
        { key: "bench", name: "Again", kind: "weighted" },
        { key: "x_dips", name: "Dips", kind: "bodyweight", goal: -1 },
        { key: "x_bad", name: "", kind: "weighted" },
        { key: "x_odd", name: "Odd", kind: "cardio" },
      ],
    });
    expect(lifts).toEqual([
      { key: "bench", name: "Bench", kind: "weighted", goal: 200 },
      { key: "x_dips", name: "Dips", kind: "bodyweight" },
    ]);
  });

  it("makes prefixed, unique keys for custom lifts", () => {
    expect(newLiftKey("Front Squat", [])).toBe("x_front_squat");
    expect(newLiftKey("Front Squat!", ["x_front_squat"])).toBe("x_front_squat_2");
    expect(newLiftKey("???", [])).toBe("x_lift");
  });
});

describe("reading a lift from a log", () => {
  it("returns null for a lift that is absent or all zeros", () => {
    expect(liftSection({}, squat)).toBeNull();
    expect(liftSection({ squat: work(0, 5, 3) }, squat)).toBeNull();
    expect(liftSection({ pullups: [{ reps: 0, sets: 1 }] }, pullups)).toBeNull();
    expect(liftSection(null, squat)).toBeNull();
  });

  it("defaults missing set counts to 1", () => {
    expect(liftSection({ squat: { warmup: [{ reps: 5, weight: 45 }], work: [{ reps: 5, weight: 225 }] } }, squat)).toEqual({
      warmup: [{ reps: 5, weight: 45, sets: 1 }],
      work: [{ reps: 5, weight: 225, sets: 1 }],
    });
  });

  it("reads power clean from the legacy key", () => {
    expect(liftSection({ power: work(135, 3, 5) }, clean)?.work[0].weight).toBe(135);
    expect(liftSection({ clean: work(140, 3), power: work(135, 3) }, clean)?.work[0].weight).toBe(140);
  });

  it("merges pull-ups stored one row per set", () => {
    const section = liftSection({ pullups: [{ reps: 8, sets: 1 }, { reps: 8, sets: 1 }, { reps: 6 }] }, pullups)!;
    expect(section.work).toEqual([
      { reps: 8, weight: 0, sets: 2 },
      { reps: 6, weight: 0, sets: 1 },
    ]);
    expect(sessionStats(section, "bodyweight")).toEqual({ value: 22, secondary: 8 });
  });
});

describe("numbers", () => {
  it("estimates a one-rep max (Epley), only for low-rep sets", () => {
    expect(estimateOneRepMax(200, 1)).toBe(200);
    expect(estimateOneRepMax(225, 5)).toBe(263);
    expect(estimateOneRepMax(100, 20)).toBeNull();
    expect(estimateOneRepMax(0, 5)).toBeNull();
  });

  it("takes the heaviest working set and the best estimate, which can differ", () => {
    const section = { warmup: [{ reps: 5, weight: 400 }], work: [{ reps: 1, weight: 250 }, { reps: 8, weight: 225 }] };
    expect(sessionStats(section, "weighted")).toEqual({ value: 250, secondary: 285 });
  });

  it("builds history oldest first, skips sessions without the lift, and finds records", () => {
    const logs = [
      log("c", "20", { squat: work(230, 5, 3) }),
      log("a", "05", { squat: work(235, 3) }),
      log("b", "10", { bench: work(150, 5) }),
      log("d", "25", { squat: work(235, 5) }),
    ];
    const history = liftHistory(logs, squat);
    expect(history.map((p) => p.value)).toEqual([235, 230, 235]);
    const records = liftRecords(history);
    // The first session to reach the best keeps the record.
    expect(records.best).toEqual({ value: 235, date: logs[1].datetime });
    expect(records.bestSecondary).toEqual({ value: 274, date: logs[3].datetime });
    expect(liftRecords([])).toEqual({ best: null, bestSecondary: null });
  });

  it("finds the last session with a lift, optionally ignoring one log", () => {
    const logs = [log("a", "05", { squat: work(200, 5) }), log("b", "10", { squat: work(205, 5) }), log("c", "15", { bench: work(150, 5) })];
    expect(lastSection(logs, squat)?.section.work[0].weight).toBe(205);
    expect(lastSection(logs, squat, "b")?.section.work[0].weight).toBe(200);
    expect(lastSection(logs, pullups)).toBeNull();
  });

  it("describes working sets", () => {
    expect(describeWork({ warmup: [], work: [{ reps: 5, weight: 225, sets: 3 }, { reps: 3, weight: 235, sets: 1 }] }, "weighted")).toBe("225 × 5 × 3, 235 × 3");
    expect(describeWork({ warmup: [], work: [{ reps: 10, sets: 3 }] }, "bodyweight")).toBe("10 × 3");
  });
});

describe("entry form", () => {
  it("starts a never-logged lift collapsed with template rows", () => {
    expect(defaultForm(squat).included).toBe(false);
    expect(defaultForm(squat).warmup).toHaveLength(4);
    expect(defaultForm(pullups)).toEqual({ included: false, warmup: [], work: [{ reps: 0, weight: 0, sets: 1 }] });
  });

  it("validates working sets", () => {
    const form = formFromSection(work(225, 5, 3), true);
    expect(formError(squat, form)).toBeNull();
    expect(formError(squat, { ...form, work: [] })).toMatch(/at least one working set/);
    expect(formError(squat, { ...form, work: [{ reps: 5, weight: "", sets: 1 }] })).toMatch(/needs a weight/);
    expect(formError(squat, { ...form, work: [{ reps: "", weight: 225, sets: 1 }] })).toMatch(/needs reps/);
    expect(formError(squat, { ...form, work: [{ reps: 5, weight: 225, sets: 0 }] })).toMatch(/at least 1/);
    expect(formError(pullups, { included: true, warmup: [], work: [{ reps: 8, weight: "", sets: 2 }] })).toBeNull();
  });

  it("stores weighted lifts as warm-up + work, dropping unfilled warm-up rows", () => {
    const stored = sectionToStore(squat, {
      included: true,
      warmup: [
        { reps: 5, weight: 45, sets: 2 },
        { reps: 5, weight: 0, sets: 1 },
        { reps: 3, weight: "", sets: 1 },
      ],
      work: [{ reps: 5, weight: 227.5, sets: 3 }],
    });
    expect(stored).toEqual({ warmup: [{ reps: 5, weight: 45, sets: 2 }], work: [{ reps: 5, weight: 227.5, sets: 3 }] });
  });

  it("stores bodyweight lifts as bare rows, and round-trips them", () => {
    const dips: LiftDef = { key: "x_dips", name: "Dips", kind: "bodyweight" };
    const stored = sectionToStore(dips, { included: true, warmup: [], work: [{ reps: 12, weight: 0, sets: 3 }] });
    expect(stored).toEqual([{ reps: 12, sets: 3 }]);
    expect(describeWork(liftSection({ x_dips: stored }, dips)!, "bodyweight")).toBe("12 × 3");
  });
});
