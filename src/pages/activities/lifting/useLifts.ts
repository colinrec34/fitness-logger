import { useMemo } from "react";
import { updateActivity } from "../../../api/client";
import { useAuth } from "../../../context/AuthContext";
import { liftsFromSettings } from "./lifts";
import type { LiftDef } from "./lifts";

// The user's lift list (from the lifting activity's settings) and a way to
// replace it.
export function useLifts() {
  const { activities, refreshActivities } = useAuth();
  const activity = activities.find((a) => a.slug === "lifting");
  const settings = activity?.settings;
  const lifts = useMemo(() => liftsFromSettings(settings), [settings]);

  async function saveLifts(next: LiftDef[]) {
    if (!activity) throw new Error("Lifting isn't one of your activities.");
    await updateActivity(activity.id, { settings: { lifts: next } });
    await refreshActivities();
  }

  return { lifts, saveLifts };
}
