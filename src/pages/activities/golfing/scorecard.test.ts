import { describe, expect, it } from "vitest";
import { buildHoleScores, resizePars, resizeScores } from "./scorecard";
import type { HoleScore } from "./types";

const shot = { lat: 1, lon: 2, takenAt: "2026-01-01T00:00:00Z" };

describe("golf scorecard", () => {
  it("resizes pars and scores", () => {
    expect(resizePars([3, 5], 4)).toEqual([3, 5, 4, 4]);
    expect(resizePars([3, 5, 4], 2)).toEqual([3, 5]);
    expect(resizePars([3], 0)).toEqual([]);
    expect(resizeScores([6], [3, 5, 4])).toEqual([6, 5, 4]);
    expect(resizeScores([6, 6, 6], [3])).toEqual([6]);
  });

  it("builds hole scores from an entered scorecard", () => {
    expect(buildHoleScores({ pars: [4, 3], strokes: [5, 3] }, undefined)).toEqual([
      { hole: 1, par: 4, strokes: 5 },
      { hole: 2, par: 3, strokes: 3 },
    ]);
  });

  it("keeps GPS shot data attached when a tracked round is edited", () => {
    const existing: HoleScore[] = [
      { hole: 1, par: 4, strokes: 4, shots: [shot] },
      { hole: 2, par: 3, strokes: 3 },
    ];
    const edited = buildHoleScores({ pars: [4, 3], strokes: [6, 3] }, existing)!;
    expect(edited[0]).toEqual({ hole: 1, par: 4, strokes: 6, shots: [shot] });
    expect(edited[1]).toEqual({ hole: 2, par: 3, strokes: 3 });
  });

  it("without a scorecard, keeps an existing one only if it holds shots", () => {
    const withShots: HoleScore[] = [{ hole: 1, par: 4, strokes: 4, shots: [shot] }];
    const plain: HoleScore[] = [{ hole: 1, par: 4, strokes: 4 }];
    expect(buildHoleScores(null, withShots)).toBe(withShots);
    expect(buildHoleScores(null, plain)).toBeUndefined();
    expect(buildHoleScores(null, undefined)).toBeUndefined();
  });
});
