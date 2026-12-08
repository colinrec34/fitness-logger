import { format, formatDistanceToNow } from "date-fns";

import Card from "../../../components/Card";
import { useLatestLog } from "../../../api/hooks";
import { useActivityId } from "../../../context/AuthContext";
import { decodeRoute, RouteMap, routeNumbers } from "./routeUtils";
import type { RouteConfig, RouteLogData } from "./types";

// Dashboard card for the latest run or hike.
export default function RouteHomeCard({ config }: { config: RouteConfig }) {
  const activityId = useActivityId(config.slug);
  const { data: latest, isPending, isError } = useLatestLog<RouteLogData>(activityId);
  const title = `${config.emoji} Latest ${config.singular}`;

  if (isPending) {
    return (
      <Card title={title}>
        <p className="text-gray-400 italic">Loading...</p>
      </Card>
    );
  }
  if (isError) {
    return (
      <Card title={title}>
        <p className="text-red-400 italic">Couldn't load the latest {config.singular.toLowerCase()}.</p>
      </Card>
    );
  }
  if (!latest) {
    return (
      <Card title={title}>
        <p className="text-gray-400 italic">No {config.plural.toLowerCase()} recorded yet.</p>
      </Card>
    );
  }

  const when = new Date(latest.datetime);
  const route = decodeRoute(latest.data ?? {});
  const n = routeNumbers(latest.data ?? {});

  return (
    <Card
      title={`${config.emoji} ${latest.data?.name ?? config.singular}`}
      subtitle={
        <span className="text-gray-400">
          {format(when, "MMMM d, yyyy")} · {formatDistanceToNow(when, { addSuffix: true })}
        </span>
      }
    >
      <div className="h-[300px] rounded-lg overflow-hidden mb-4">
        {route.length > 1 ? (
          <RouteMap route={route} name={latest.data?.name} scrollWheelZoom />
        ) : (
          <div className="flex items-center justify-center h-full text-gray-400 italic bg-slate-700">
            Route data not available
          </div>
        )}
      </div>

      <div className="text-sm text-gray-200 space-y-1">
        <p>
          <strong>Distance:</strong> {n.distance}
        </p>
        <p>
          <strong>Elevation Gain:</strong> {n.elevation}
        </p>
        <p>
          <strong>Duration:</strong> {n.duration}
        </p>
        <p>
          <strong>Pace:</strong> {n.pace}
        </p>
      </div>
    </Card>
  );
}
