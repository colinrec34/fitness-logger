import { movingAverage } from "../../../lib/trends";

export interface WeighIn {
  datetime: string;
  weight: number;
}

export interface TrendPoint {
  time: number;
  value: number;
  datetime: string;
  average: number; // trailing 7-day mean
}

// Weigh-ins oldest first, each with its trailing 7-day average.
export function weightTrend(weighIns: WeighIn[]): TrendPoint[] {
  return movingAverage(
    weighIns
      .filter((w) => Number.isFinite(w.weight))
      .map((w) => ({ time: Date.parse(w.datetime), value: w.weight, datetime: w.datetime }))
      .sort((a, b) => a.time - b.time),
    7
  );
}

export interface WeightSummary {
  current: number;
  currentDate: string;
  average: number; // 7-day average at the latest weigh-in
  // Change in the 7-day average versus that many days before the latest
  // weigh-in; null when there's no weigh-in that far back.
  change30: number | null;
  change90: number | null;
}

const round1 = (n: number) => Math.round(n * 10) / 10;

export function weightSummary(trend: TrendPoint[]): WeightSummary | null {
  const last = trend[trend.length - 1];
  if (!last) return null;
  const changeOver = (days: number) => {
    const cutoff = last.time - days * 86400000;
    let earlier: TrendPoint | undefined;
    for (const p of trend) {
      if (p.time > cutoff) break;
      earlier = p;
    }
    return earlier ? round1(last.average - earlier.average) : null;
  };
  return { current: round1(last.value), currentDate: last.datetime, average: last.average, change30: changeOver(30), change90: changeOver(90) };
}
