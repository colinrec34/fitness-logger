export interface SetEntry {
  reps: number;
  weight?: number; // optional for bodyweight exercises
  sets?: number; // optional, default 1 if missing
}

export interface LiftSection {
  warmup: SetEntry[];
  work: SetEntry[];
}

export interface LiftingLogData {
  squat?: LiftSection;
  bench?: LiftSection;
  overhead?: LiftSection;
  deadlift?: LiftSection;
  clean?: LiftSection;
  power?: LiftSection; // legacy key for clean, read-only
  pullups?: { reps: number; sets?: number }[];
  notes?: string;
}

import type { LogRow as ApiLogRow } from "../../../api/client";

export type LogRow = ApiLogRow<LiftingLogData>;
