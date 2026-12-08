import { useEffect } from "react";
import { MapContainer, TileLayer, Marker, Popup, useMap } from "react-leaflet";
import "../../../lib/leafletIconFix";
import { format, formatDistanceToNow } from "date-fns";

import Card from "../../../components/Card";
import { useLatestLog, useLocations } from "../../../api/hooks";
import { useActivityId } from "../../../context/AuthContext";
import type { SessionConfig, SessionData } from "./config";

function FitToMarker({ lat, lon }: { lat: number; lon: number }) {
  const map = useMap();
  useEffect(() => {
    map.setView([lat, lon], 12, { animate: true });
  }, [lat, lon, map]);
  return null;
}

// Dashboard card for a session activity: latest session, where, and its numbers.
export default function SessionHomeCard({ config }: { config: SessionConfig }) {
  const activityId = useActivityId(config.slug);
  const latestQuery = useLatestLog<SessionData>(activityId);
  const locationsQuery = useLocations(activityId);

  const latest = latestQuery.data;
  const location = latest?.location_id ? locationsQuery.data?.find((l) => l.id === latest.location_id) : undefined;
  const fallbackTitle = `${config.emoji} ${config.cardFallbackTitle ?? `Last ${config.name} Session`}`;

  if (latestQuery.isPending || (latest?.location_id && locationsQuery.isPending)) {
    return (
      <Card title={fallbackTitle}>
        <p className="text-gray-400 italic">Loading...</p>
      </Card>
    );
  }
  if (latestQuery.isError) {
    return (
      <Card title={fallbackTitle}>
        <p className="text-red-400 italic">Couldn't load the latest session.</p>
      </Card>
    );
  }
  if (!latest) {
    return (
      <Card title={fallbackTitle}>
        <p className="text-gray-400 italic">No sessions logged yet.</p>
      </Card>
    );
  }

  const when = new Date(latest.datetime);
  const rows = config.card
    .map((row) => ({ label: row.label, value: row.value(latest.data ?? {}) }))
    .filter((row) => row.value !== null && row.value !== undefined && row.value !== "");
  const hasCoords = location?.lat != null && location?.lon != null;

  return (
    <Card
      title={location?.name ? `${config.emoji} ${location.name}` : fallbackTitle}
      subtitle={
        <span className="text-gray-400">
          {format(when, "MMMM d, yyyy")} · {formatDistanceToNow(when, { addSuffix: true })}
        </span>
      }
      footer={latest.data?.notes && <p className="pt-2 text-gray-400 italic">“{latest.data.notes}”</p>}
    >
      {hasCoords && (
        <div className="h-[300px] rounded-lg overflow-hidden mb-4">
          <MapContainer center={[location.lat, location.lon]} zoom={11} className="h-full w-full">
            <TileLayer url="https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png" />
            <Marker position={[location.lat, location.lon]}>
              <Popup>{location.name}</Popup>
            </Marker>
            <FitToMarker lat={location.lat} lon={location.lon} />
          </MapContainer>
        </div>
      )}
      <ul className="text-gray-300 text-sm space-y-1">
        {rows.map((row) => (
          <li key={row.label}>
            <strong>{row.label}:</strong> {row.value}
          </li>
        ))}
      </ul>
    </Card>
  );
}
