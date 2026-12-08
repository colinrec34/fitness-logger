import { useEffect, useRef, useState } from "react";
import {
  MapContainer,
  TileLayer,
  Polyline,
  Tooltip,
  Marker,
  useMap,
} from "react-leaflet";
import type { LatLngBoundsExpression } from "leaflet";
import polyline from "@mapbox/polyline";
import { format } from "date-fns";

import { supabase } from "../../../api/supabaseClient";
import { metersToFeet } from "../../../lib/units";
import { useAuth, useActivityId } from "../../../context/AuthContext";
import StatisticsSection from "../../../components/StatisticsSection";
import { filterLogsByRange, type TimeRange } from "../../../components/TimeRangeFilter";

import type { LogRow } from "./types";

function metersToMiles(meters: number) {
  return meters / 1609.34;
}

function movingSeconds(data: { moving_time?: number; elapsed_time?: number }): number {
  return data.moving_time || data.elapsed_time || 0;
}

function formatDuration(durationSeconds: number): string {
  const totalSeconds = Math.round(durationSeconds);
  const hours = Math.floor(totalSeconds / 3600);
  const minutes = Math.floor((totalSeconds % 3600) / 60);
  const seconds = totalSeconds % 60;
  return `${hours}h ${minutes.toString().padStart(2, "0")}m ${seconds
    .toString()
    .padStart(2, "0")}s`;
}

const formatPace = (durationSeconds?: number, distance?: number) => {
  if (durationSeconds == null || distance == null || distance === 0)
    return "Pace N/A";
  const totalSecondsPerMile = durationSeconds / distance;
  const minutes = Math.floor(totalSecondsPerMile / 60);
  const seconds = Math.round(totalSecondsPerMile % 60);
  return `${minutes}:${seconds.toString().padStart(2, "0")} / mi`;
};

const FitBounds = ({ route }: { route: [number, number][] }) => {
  const map = useMap();
  useEffect(() => {
    if (route.length > 1) {
      map.fitBounds(route as LatLngBoundsExpression, { padding: [20, 20] });
    }
  }, [route, map]);
  return null;
};

export default function Hiking() {
  const activityId = useActivityId("hiking");
  const { user } = useAuth();
  const [logs, setLogs] = useState<LogRow[]>([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [range, setRange] = useState<TimeRange>("Max");
  const [highlightedId, setHighlightedId] = useState<string | null>(null);
  const cardRefs = useRef<Record<string, HTMLDivElement | null>>({});

  useEffect(() => {
    if (!highlightedId) return;
    const timer = setTimeout(() => setHighlightedId(null), 2000);
    return () => clearTimeout(timer);
  }, [highlightedId]);

  const scrollToLog = (id: string) => {
    cardRefs.current[id]?.scrollIntoView({ behavior: "smooth", block: "start" });
    setHighlightedId(id);
  };

  useEffect(() => {
    async function fetchAllLogs() {
      if (!user) return;
      setLoading(true);
      setError(null);

      const { data, error } = await supabase
        .from("logs")
        .select("*")
        .eq("user_id", user.id)
        .eq("activity_id", activityId)
        .order("datetime", { ascending: false });

      if (error) {
        console.error("Error fetching logs:", error);
        setError("Failed to load hikes. Please refresh.");
        setLogs([]);
      } else if (data) {
        setLogs(data);
      }
      setLoading(false);
    }
    fetchAllLogs();
  }, [user, activityId]);

  const filteredLogs = filterLogsByRange(logs, range, (log) => log.datetime);

  const allStartCoords: [number, number][] = filteredLogs
    .map((log) => {
      const encoded = log.data.map?.summary_polyline;
      if (!encoded) return null;
      const coords = polyline.decode(encoded);
      return coords.length > 0 ? coords[0] : null;
    })
    .filter(
      (coord): coord is [number, number] =>
        Array.isArray(coord) && coord.length === 2
    );

  return (
    <div className="p-6">
      <h1 className="text-3xl font-bold mb-4">Hikes</h1>
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        {/* Logs column */}
        <div className="lg:block overflow-y-auto max-h-[calc(100vh-150px)] pr-2 space-y-6 scroll-hide">
          {loading ? (
            <p className="text-gray-400 italic">Loading hikes...</p>
          ) : error ? (
            <p className="text-red-400 italic">{error}</p>
          ) : logs.length === 0 ? (
            <p className="text-gray-400 italic">No hikes found.</p>
          ) : (
            logs.map((log) => (
              <div
                key={log.id}
                ref={(el) => {
                  cardRefs.current[log.id] = el;
                }}
                className={`bg-slate-800 rounded-xl p-4 shadow-md flex flex-col transition-shadow duration-300 ${
                  highlightedId === log.id ? "ring-2 ring-[#32CD32]" : ""
                }`}
              >
                <h2 className="text-xl font-semibold">
                  {log.data.name} —{" "}
                  {format(new Date(log.datetime), "MMMM dd, yyyy")}
                </h2>
                <p className="text-sm text-gray-300">
                  {metersToMiles(log.data.distance).toFixed(2)} mi ·{" "}
                  {metersToFeet(log.data.total_elevation_gain ?? 0).toFixed(0)} ft ·{" "}
                  {formatDuration(movingSeconds(log.data))} ·{" "}
                  {formatPace(
                    movingSeconds(log.data),
                    metersToMiles(log.data.distance)
                  )}
                </p>
                {log.data.map.summary_polyline?.length > 1 ? (
                  <div className="w-full aspect-[4/3] relative mt-4 rounded overflow-hidden">
                    <MapContainer
                      center={polyline.decode(log.data.map.summary_polyline)[0]}
                      zoom={15}
                      scrollWheelZoom={false}
                      style={{ height: "100%", width: "100%" }}
                    >
                      <TileLayer url="https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png" />
                      <Polyline
                        positions={polyline.decode(log.data.map.summary_polyline)}
                        color="#1e293b"
                        weight={8}
                      />
                      <Polyline
                        positions={polyline.decode(log.data.map.summary_polyline)}
                        color="#32CD32"
                        weight={4}
                      >
                        <Tooltip sticky>{log.data.name}</Tooltip>
                      </Polyline>
                      <FitBounds
                        route={polyline.decode(log.data.map.summary_polyline)}
                      />
                    </MapContainer>
                  </div>
                ) : null}
              </div>
            ))
          )}
        </div>

        {/* Stats + map column */}
        <div className="lg:block space-y-6 text-gray-200">
          <StatisticsSection
            logs={logs}
            getDate={(log) => log.datetime}
            range={range}
            onRangeChange={setRange}
            computeStats={(filtered) => [
              { label: "Total Hikes", value: filtered.length },
              { label: "Total Distance", value: `${metersToMiles(filtered.reduce((s, l) => s + l.data.distance, 0)).toFixed(2)} mi` },
              { label: "Total Elevation Gain", value: `${metersToFeet(filtered.reduce((s, l) => s + (l.data.total_elevation_gain ?? 0), 0)).toFixed(0)} ft` },
            ]}
          />

          {allStartCoords.length > 0 && (
            <div className="bg-slate-800 p-4 rounded-xl shadow-md">
              <h2 className="text-lg font-semibold text-white mb-2">
                Trail Locations
              </h2>
              <div className="h-[40vh] sm:h-[50vh] lg:h-[60vh] w-full rounded overflow-hidden">
                <MapContainer
                  bounds={allStartCoords as LatLngBoundsExpression}
                  scrollWheelZoom={true}
                  style={{ height: "100%", width: "100%" }}
                >
                  <TileLayer url="https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png" />
                  {filteredLogs.map(
                    (log, i) =>
                      polyline.decode(log.data.map.summary_polyline)[0] && (
                        <Marker
                          key={i}
                          position={
                            polyline.decode(log.data.map.summary_polyline)[0]
                          }
                          eventHandlers={{ click: () => scrollToLog(log.id) }}
                        >
                          <Tooltip>
                            <div className="text-sm">
                              <p className="font-semibold">{log.data.name}</p>
                              <p>
                                {format(new Date(log.datetime), "MMMM dd, yyyy")}
                              </p>
                              <p>
                                {metersToMiles(log.data.distance)?.toFixed(2)} mi
                              </p>
                              <p>
                                {metersToFeet(log.data.total_elevation_gain ?? 0).toFixed(0)} ft
                              </p>
                              <p>{formatDuration(movingSeconds(log.data))}</p>
                              <p>
                                {formatPace(
                                  movingSeconds(log.data),
                                  metersToMiles(log.data.distance)
                                )}
                              </p>
                            </div>
                          </Tooltip>
                        </Marker>
                      )
                  )}
                </MapContainer>
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
