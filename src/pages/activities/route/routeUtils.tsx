import { useEffect } from "react";
import { MapContainer, Polyline, TileLayer, Tooltip, useMap } from "react-leaflet";
import "../../../lib/leafletIconFix";
import type { LatLngBoundsExpression } from "leaflet";
import polyline from "@mapbox/polyline";

import { formatDuration, formatPace, metersToMiles } from "../../../lib/format";
import { metersToFeet } from "../../../lib/units";
import type { RouteLogData } from "./types";

export function decodeRoute(data: RouteLogData): [number, number][] {
  const encoded = data.map?.summary_polyline;
  return encoded ? polyline.decode(encoded) : [];
}

export function movingSeconds(data: RouteLogData): number {
  return data.moving_time || data.elapsed_time || 0;
}

// Distance, elevation (stored in metres, shown in feet), time and pace.
export function routeNumbers(data: RouteLogData) {
  const miles = metersToMiles(data.distance ?? 0);
  const seconds = movingSeconds(data);
  return {
    distance: `${miles.toFixed(2)} mi`,
    elevation: `${metersToFeet(data.total_elevation_gain ?? 0).toFixed(0)} ft`,
    duration: seconds ? formatDuration(seconds) : "Time N/A",
    pace: formatPace(seconds, miles),
  };
}

function FitBounds({ route }: { route: [number, number][] }) {
  const map = useMap();
  useEffect(() => {
    if (route.length > 1) map.fitBounds(route as LatLngBoundsExpression, { padding: [20, 20] });
  }, [route, map]);
  return null;
}

export function RouteMap({ route, name, scrollWheelZoom = false }: { route: [number, number][]; name?: string; scrollWheelZoom?: boolean }) {
  return (
    <MapContainer center={route[0]} zoom={15} scrollWheelZoom={scrollWheelZoom} style={{ height: "100%", width: "100%" }}>
      <TileLayer url="https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png" />
      <Polyline positions={route} color="#1e293b" weight={8} />
      <Polyline positions={route} color="#32CD32" weight={4}>
        {name && <Tooltip sticky>{name}</Tooltip>}
      </Polyline>
      <FitBounds route={route} />
    </MapContainer>
  );
}
