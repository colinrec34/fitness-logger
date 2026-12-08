import { useQuery, useQueryClient } from "@tanstack/react-query";
import { latestLog, latestLogTimes, listLocations, listLogs } from "./client";
import type { LocationRow, LogRow } from "./client";

// Every log query key starts with "logs", so one invalidation after a write
// refreshes the page, its home card, the dashboard ordering and the schedule.
export const keys = {
  logs: (activityId: string) => ["logs", activityId, "all"] as const,
  latestLog: (activityId: string) => ["logs", activityId, "latest"] as const,
  latestTimes: ["logs", "latest-times"] as const,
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

// Just the newest log (what a dashboard card needs).
export function useLatestLog<D = Record<string, unknown>>(activityId: string) {
  return useQuery<LogRow<D> | null>({
    queryKey: keys.latestLog(activityId),
    queryFn: () => latestLog<D>(activityId),
    enabled: !!activityId,
  });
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
