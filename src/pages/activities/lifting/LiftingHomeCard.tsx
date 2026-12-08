import ActivityCard from "../../../components/ActivityCard";
import LocationMap from "../../../components/LocationMap";
import { useLatestLog, useLocations } from "../../../api/hooks";
import { useActivityId } from "../../../context/AuthContext";

import { describeWork, liftSection } from "./lifts";
import { useLifts } from "./useLifts";
import type { LiftingLogData } from "./types";

const frame = { href: "/lifting", emoji: "🏋️‍♂️", logLabel: "Log lifting", fallbackTitle: "Last Lifting Session" };

// Dashboard card for the latest lifting session, in the same shape as every
// other activity's card: where, when, and the working sets of each lift done.
// Records and goals live in the profile (components/profile).
export default function LiftingHomeCard() {
  const activityId = useActivityId("lifting");
  const { lifts } = useLifts();
  const latestQuery = useLatestLog<LiftingLogData>(activityId);
  const locationsQuery = useLocations(activityId);

  const latest = latestQuery.data;
  const location = latest?.location_id ? locationsQuery.data?.find((l) => l.id === latest.location_id) : undefined;

  if (latestQuery.isPending || (latest?.location_id && locationsQuery.isPending)) return <ActivityCard {...frame} status="loading" />;
  if (latestQuery.isError) return <ActivityCard {...frame} status="error" />;
  if (!latest) return <ActivityCard {...frame} status={{ empty: "No sessions logged yet." }} />;

  const rows = lifts.flatMap((def) => {
    const section = liftSection(latest.data, def);
    return section ? [{ label: def.name, value: `${describeWork(section, def.kind)}${def.kind === "weighted" ? " lbs" : " reps"}` }] : [];
  });

  return (
    <ActivityCard
      {...frame}
      title={location?.name}
      when={new Date(latest.datetime)}
      map={location?.lat != null && location?.lon != null && <LocationMap name={location.name} lat={location.lat} lon={location.lon} />}
      rows={rows}
      notes={latest.data.notes}
    />
  );
}
