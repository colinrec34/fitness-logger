import type { HoleScore } from "./types";

// Pads/truncates a list of pars to `holes` entries, defaulting new holes to par 4.
export function resizePars(pars: number[], holes: number): number[] {
  const next = pars.slice(0, Math.max(holes, 0));
  while (next.length < holes) next.push(4);
  return next;
}

// Pads/truncates per-hole scores to match the pars, defaulting a new hole's
// score to its par (a reasonable starting point to edit from).
export function resizeScores(scores: number[], pars: number[]): number[] {
  const next = scores.slice(0, pars.length);
  while (next.length < pars.length) next.push(pars[next.length] ?? 4);
  return next;
}

/**
 * The `holeScores` to save for a round.
 *
 * Rounds recorded with live GPS tracking (parked on the
 * feature/golf-live-tracking branch) carry per-hole shot data this page
 * doesn't show; it stays attached when such a round is edited. With no
 * scorecard entered, an existing scorecard is kept only if it holds shots.
 */
export function buildHoleScores(
  scorecard: { pars: number[]; strokes: number[] } | null,
  existing: HoleScore[] | undefined
): HoleScore[] | undefined {
  if (scorecard) {
    return scorecard.strokes.map((strokes, i) => ({
      hole: i + 1,
      par: scorecard.pars[i],
      strokes,
      ...(existing?.[i]?.shots?.length ? { shots: existing[i].shots } : {}),
    }));
  }
  return existing?.some((h) => h.shots?.length) ? existing : undefined;
}
