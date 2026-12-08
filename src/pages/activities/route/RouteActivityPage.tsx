import { useEffect, useMemo, useRef, useState } from "react";
import { MapContainer, TileLayer, Tooltip, Marker } from "react-leaflet";
import "../../../lib/leafletIconFix";
import type { LatLngBoundsExpression } from "leaflet";
import { format } from "date-fns";

import { useLogs } from "../../../api/hooks";
import { useActivityId } from "../../../context/AuthContext";
import { metersToMiles } from "../../../lib/format";
import { metersToFeet } from "../../../lib/units";
import LazyMount from "../../../components/LazyMount";
import StatisticsSection from "../../../components/StatisticsSection";
import { filterLogsByRange, type TimeRange } from "../../../components/TimeRangeFilter";

import RouteInsights from "./RouteInsights";
import { decodeRoute, RouteMap, routeNumbers } from "./routeUtils";
import type { RouteConfig, RouteLogData } from "./types";

// Read-only page for GPS-tracked activities (runs, hikes) that arrive through
// the Health Auto Export ingest: one card per outing with its route, plus
// records and trends, totals and a map of start points.
export default function RouteActivityPage({ config }: { config: RouteConfig }) {
  const activityId = useActivityId(config.slug);
  const logsQuery = useLogs<RouteLogData>(activityId);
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

  // Newest first, each with its decoded route (decoding once, not per render).
  const entries = useMemo(
    () =>
      (logsQuery.data ?? [])
        .map((log) => ({ log, route: decodeRoute(log.data ?? {}) }))
        .sort((a, b) => b.log.datetime.localeCompare(a.log.datetime)),
    [logsQuery.data]
  );
  const logs = entries.map((e) => e.log);
  const filteredIds = new Set(filterLogsByRange(logs, range, (log) => log.datetime).map((l) => l.id));
  const starts = entries.filter((e) => filteredIds.has(e.log.id) && e.route.length > 0);
  const plural = config.plural.toLowerCase();

  return (
    <div className="p-6">
      <h1 className="text-3xl font-bold mb-4">{config.plural}</h1>

      <RouteInsights config={config} logs={logs} onSelect={scrollToLog} />

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        <div className="overflow-y-auto max-h-[calc(100vh-150px)] pr-2 space-y-6 scroll-hide">
          {logsQuery.isPending ? (
            <p className="text-gray-400 italic">Loading {plural}...</p>
          ) : logsQuery.isError ? (
            <p className="text-red-400 italic">Failed to load {plural}. Please refresh.</p>
          ) : entries.length === 0 ? (
            <p className="text-gray-400 italic">No {plural} found.</p>
          ) : (
            entries.map(({ log, route }) => {
              const n = routeNumbers(log.data ?? {});
              return (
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
                    {log.data?.name ?? config.singular} — {format(new Date(log.datetime), "MMMM dd, yyyy")}
                  </h2>
                  <p className="text-sm text-gray-300">
                    {n.distance} · {n.elevation} · {n.duration} · {n.pace}
                  </p>
                  {route.length > 1 && (
                    <LazyMount className="w-full aspect-[4/3] relative mt-4 rounded overflow-hidden bg-slate-700">
                      <RouteMap route={route} name={log.data?.name} />
                    </LazyMount>
                  )}
                </div>
              );
            })
          )}
        </div>

        <div className="flex flex-col space-y-6 text-gray-200 lg:h-[calc(100vh-150px)]">
          <StatisticsSection
            logs={logs}
            getDate={(log) => log.datetime}
            range={range}
            onRangeChange={setRange}
            computeStats={(filtered) => [
              { label: `Total ${config.plural}`, value: filtered.length },
              {
                label: "Total Distance",
                value: `${metersToMiles(filtered.reduce((s, l) => s + (l.data?.distance ?? 0), 0)).toFixed(2)} mi`,
              },
              {
                label: "Total Elevation Gain",
                value: `${metersToFeet(filtered.reduce((s, l) => s + (l.data?.total_elevation_gain ?? 0), 0)).toFixed(0)} ft`,
              },
            ]}
          />

          {starts.length > 0 && (
            <div className="flex-1 bg-slate-800 rounded-xl p-4 shadow-md flex flex-col">
              <h2 className="text-lg font-semibold text-white mb-2">{config.mapTitle}</h2>
              <div className="flex-1 min-h-[40vh] rounded overflow-hidden">
                <MapContainer
                  // Re-create when the set of points changes so the map re-fits.
                  key={`${range}-${starts.length}`}
                  bounds={starts.map((e) => e.route[0]) as LatLngBoundsExpression}
                  scrollWheelZoom={false}
                  style={{ height: "100%", width: "100%" }}
                >
                  <TileLayer url="https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png" />
                  {starts.map(({ log, route }) => {
                    const n = routeNumbers(log.data ?? {});
                    return (
                      <Marker key={log.id} position={route[0]} eventHandlers={{ click: () => scrollToLog(log.id) }}>
                        <Tooltip>
                          <div className="text-sm">
                            <p className="font-semibold">{log.data?.name}</p>
                            <p>{format(new Date(log.datetime), "MMMM dd, yyyy")}</p>
                            <p>{n.distance}</p>
                            <p>{n.elevation}</p>
                            <p>{n.duration}</p>
                            <p>{n.pace}</p>
                          </div>
                        </Tooltip>
                      </Marker>
                    );
                  })}
                </MapContainer>
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
