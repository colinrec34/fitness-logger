import type { LogRow as ApiLogRow } from "../../../api/client";

export interface SetEntry {
  reps: number;
  weight?: number; // absent for bodyweight lifts
  sets?: number; // repeats of this row; 1 if missing
}

export interface LiftSection {
  warmup: SetEntry[];
  work: SetEntry[];
}

// A lifting log's `data`: one entry per lift done that session, keyed by the
// lift's key (see lifts.ts), plus notes. A weighted lift is a LiftSection; a
// bodyweight lift is a bare list of { reps, sets } rows. A lift that wasn't
// done is simply absent (older logs may hold it with zero weights instead).
export interface LiftingLogData {
  notes?: string;
  [liftKey: string]: LiftSection | SetEntry[] | string | undefined;
}

export type LogRow = ApiLogRow<LiftingLogData>;
