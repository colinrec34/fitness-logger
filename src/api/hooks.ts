import { useQuery, useQueryClient } from "@tanstack/react-query";
import { latestLog, latestLogTimes, listLocations, listLogs, listTimeline } from "./client";
import type { LocationRow, LogRow } from "./client";

// Every log query key starts with "logs", so one invalidation after a write
// refreshes the page, its home card, the dashboard ordering and the schedule.
export const keys = {
  logs: (activityId: string) => ["logs", activityId, "all"] as const,
  slimLogs: (activityId: string) => ["logs", activityId, "slim"] as const,
  latestLog: (activityId: string) => ["logs", activityId, "latest"] as const,
  latestTimes: ["logs", "latest-times"] as const,
  timeline: (fromIso: string) => ["logs", "timeline", fromIso] as const,
  adherenceRange: (from: string, to: string) => ["schedule", "adherence", from, to] as const,
  locations: (activityId: string) => ["locations", activityId] as const,
  allLocations: ["locations", "all"] as const,
  adherence: ["schedule", "adherence"] as const,
};

// All of the caller's logs for an activity, oldest first.
export function useLogs<D = Record<string, unknown>>(activityId: string) {
  return useQuery<LogRow<D>[]>({
    queryKey: keys.logs(activityId),
    queryFn: () => listLogs<D>({ activityId }),
    enabled: !!activityId,
  });
}

// All logs for an activity without their GPS routes: for totals and records
// (the dashboard profile), where downloading every polyline would be waste.
export function useSlimLogs<D = Record<string, unknown>>(activityId: string) {
  return useQuery<LogRow<D>[]>({
    queryKey: keys.slimLogs(activityId),
    queryFn: () => listLogs<D>({ activityId, slim: true }),
    enabled: !!activityId,
  });
}

// Just the newest log (what a dashboard card needs).
export function useLatestLog<D = Record<string, unknown>>(activityId: string) {
  return useQuery<LogRow<D> | null>({
    queryKey: keys.latestLog(activityId),
    queryFn: () => latestLog<D>(activityId),
    enabled: !!activityId,
  });
}

// Every log's activity and time since `from` (pass a stable Date).
export function useTimeline(from: Date) {
  return useQuery({ queryKey: keys.timeline(from.toISOString()), queryFn: () => listTimeline(from) });
}

export function useLatestLogTimes() {
  return useQuery({ queryKey: keys.latestTimes, queryFn: latestLogTimes });
}

export function useLocations<D = unknown>(activityId: string) {
  return useQuery<LocationRow<D>[]>({
    queryKey: keys.locations(activityId),
    queryFn: () => listLocations<D>(activityId),
    enabled: !!activityId,
  });
}

// Call after creating, editing or deleting a log.
export function useInvalidateLogs() {
  const qc = useQueryClient();
  return () =>
    Promise.all([
      qc.invalidateQueries({ queryKey: ["logs"] }),
      qc.invalidateQueries({ queryKey: keys.adherence }),
    ]);
}

export function useInvalidateLocations() {
  const qc = useQueryClient();
  return () => qc.invalidateQueries({ queryKey: ["locations"] });
}
