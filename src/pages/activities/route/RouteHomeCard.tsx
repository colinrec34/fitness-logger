import ActivityCard from "../../../components/ActivityCard";
import { useLatestLog } from "../../../api/hooks";
import { useActivityId } from "../../../context/AuthContext";
import { decodeRoute, RouteMap, routeNumbers } from "./routeUtils";
import type { RouteConfig, RouteLogData } from "./types";

// Dashboard card for the latest run or hike.
export default function RouteHomeCard({ config }: { config: RouteConfig }) {
  const activityId = useActivityId(config.slug);
  const { data: latest, isPending, isError } = useLatestLog<RouteLogData>(activityId);
  const frame = { href: `/${config.slug}`, emoji: config.emoji, fallbackTitle: `Latest ${config.singular}` };

  if (isPending) return <ActivityCard {...frame} status="loading" />;
  if (isError) return <ActivityCard {...frame} status="error" />;
  if (!latest) return <ActivityCard {...frame} status={{ empty: `No ${config.plural.toLowerCase()} recorded yet.` }} />;

  const route = decodeRoute(latest.data ?? {});
  const n = routeNumbers(latest.data ?? {});

  return (
    <ActivityCard
      {...frame}
      title={latest.data?.name ?? config.singular}
      when={new Date(latest.datetime)}
      map={route.length > 1 && <RouteMap route={route} name={latest.data?.name} />}
      rows={[
        { label: "Distance", value: n.distance },
        { label: "Elevation Gain", value: n.elevation },
        { label: "Duration", value: n.duration },
        { label: "Pace", value: n.pace },
      ]}
    />
  );
}
