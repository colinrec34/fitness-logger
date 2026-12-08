import ActivityCard from "../../../components/ActivityCard";
import LocationMap from "../../../components/LocationMap";
import { useLatestLog, useLocations } from "../../../api/hooks";
import { useActivityId } from "../../../context/AuthContext";
import type { SessionConfig, SessionData } from "./config";

// Dashboard card for a session activity: latest session, where, and its numbers.
export default function SessionHomeCard({ config }: { config: SessionConfig }) {
  const activityId = useActivityId(config.slug);
  const latestQuery = useLatestLog<SessionData>(activityId);
  const locationsQuery = useLocations(activityId);

  const latest = latestQuery.data;
  const location = latest?.location_id ? locationsQuery.data?.find((l) => l.id === latest.location_id) : undefined;
  const frame = {
    href: `/${config.slug}`,
    emoji: config.emoji,
    logLabel: `Log ${config.name.toLowerCase()}`,
    fallbackTitle: config.cardFallbackTitle ?? `Last ${config.name} Session`,
  };

  if (latestQuery.isPending || (latest?.location_id && locationsQuery.isPending)) return <ActivityCard {...frame} status="loading" />;
  if (latestQuery.isError) return <ActivityCard {...frame} status="error" />;
  if (!latest) return <ActivityCard {...frame} status={{ empty: "No sessions logged yet." }} />;

  const rows = config.card
    .map((row) => ({ label: row.label, value: row.value(latest.data ?? {}) }))
    .filter((row) => row.value !== null && row.value !== undefined && row.value !== "");

  return (
    <ActivityCard
      {...frame}
      title={location?.name}
      when={new Date(latest.datetime)}
      map={location?.lat != null && location?.lon != null && <LocationMap name={location.name} lat={location.lat} lon={location.lon} />}
      rows={rows}
      notes={latest.data?.notes}
    />
  );
}
