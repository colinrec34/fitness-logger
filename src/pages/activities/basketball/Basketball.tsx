import { useEffect, useRef, useState } from "react";
import type { LatLngExpression } from "leaflet";
import { format } from "date-fns";
import { MapContainer, TileLayer, Marker, Tooltip } from "react-leaflet";
import { supabase } from "../../../api/supabaseClient";
import { useAuth, useActivityId } from "../../../context/AuthContext";
import { currentDatetimeLocal } from "../../../lib/datetimeLocal";
import {
  groupLogsByLocation,
  FitBoundsPoints,
} from "../../../lib/locationUtils";
import StatisticsSection from "../../../components/StatisticsSection";
import LocationSearchInput from "../../../components/LocationSearchInput";
import { EditingBanner, LogRowActions } from "../../../components/LogEditControls";
import { useLogEditor } from "../../../lib/useLogEditor";
import {
  filterLogsByRange,
  type TimeRange,
} from "../../../components/TimeRangeFilter";

import type { LocationRow, LogRow } from "./types";

export default function Basketball() {
  const { user } = useAuth();
  const activityId = useActivityId("basketball");
  const [showAddLocation, setShowAddLocation] = useState(false);
  const [range, setRange] = useState<TimeRange>("Max");
  const [datetime, setDatetime] = useState(currentDatetimeLocal);
  const [logs, setLogs] = useState<LogRow[]>([]);
  const [locations, setLocations] = useState<LocationRow[]>([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [newLocationName, setNewLocationName] = useState("");
  const [newLat, setNewLat] = useState("");
  const [newLon, setNewLon] = useState("");

  const [highlightedId, setHighlightedId] = useState<string | null>(null);
  const cardRefs = useRef<Record<string, HTMLLIElement | null>>({});

  useEffect(() => {
    if (!highlightedId) return;
    const timer = setTimeout(() => setHighlightedId(null), 2000);
    return () => clearTimeout(timer);
  }, [highlightedId]);

  const scrollToLog = (id: string) => {
    cardRefs.current[id]?.scrollIntoView({ behavior: "smooth", block: "start" });
    setHighlightedId(id);
  };

  const [form, setForm] = useState({
    location: "",
    duration_min: 60,
    games: 0,
    players: 0,
    notes: "",
  });

  async function addNewLocation() {
    if (!user || !newLocationName || !newLat || !newLon) {
      alert("Please provide name, lat, and lon.");
      return;
    }

    try {
      const { data: created, error } = await supabase.from("locations").insert({
        user_id: user.id,
        activity_id: activityId,
        name: newLocationName,
        lat: parseFloat(newLat),
        lon: parseFloat(newLon),
      });

      if (error) throw error;

      setForm((f) => ({ ...f, location: created?.id ?? "" }));
      setNewLocationName("");
      setNewLat("");
      setNewLon("");
      setShowAddLocation(false);
      const { data } = await supabase
        .from("locations")
        .select("*")
        .eq("user_id", user.id)
        .eq("activity_id", activityId);
      if (data) setLocations(data);
    } catch (err) {
      console.error("Failed to add location:", err);
      alert(err instanceof Error ? err.message : "Error adding location.");
    }
  }

  useEffect(() => {
    async function fetchAllLocations() {
      if (!user) return;
      const { data, error } = await supabase
        .from("locations")
        .select("*")
        .eq("user_id", user.id)
        .eq("activity_id", activityId);
      if (error) {
        console.error("Error fetching locations:", error);
        setLocations([]);
      } else if (data) {
        setLocations(data);
      }
    }
    fetchAllLocations();
  }, [user, activityId]);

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
        .order("datetime", { ascending: true });

      if (error) {
        console.error("Error fetching logs:", error);
        setError("Failed to load Basketball sessions. Please refresh.");
        setLogs([]);
      } else if (data) {
        setLogs(data);
      }
      setLoading(false);
    }
    fetchAllLogs();
  }, [user, activityId]);

  // Picking a day that already has a session loads it for editing.
  const editor = useLogEditor<LogRow>({
    activityId,
    datetime,
    setDatetime,
    onLoad: (log) =>
      setForm({
        location: log.location_id ?? "",
        duration_min: log.data?.duration_min || 0,
        games: log.data?.games || 0,
        players: log.data?.players || 0,
        notes: log.data?.notes || "",
      }),
    onReset: () => setForm({ location: "", duration_min: 0, games: 0, players: 0, notes: "" }),
  });

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!user) return;
    if (!form.location) {
      alert("Please select a location.");
      return;
    }

    try {
      await editor.save({
        datetime,
        location_id: form.location,
        data: {
          duration_min: form.duration_min,
          games: form.games,
          players: form.players,
          notes: form.notes,
        },
      });

      alert("Basketball session logged!");

      const { data: updatedLogs, error: fetchError } = await supabase
        .from("logs")
        .select("*")
        .eq("user_id", user.id)
        .eq("activity_id", activityId)
        .order("datetime", { ascending: true });

      if (!fetchError && updatedLogs) setLogs(updatedLogs);
    } catch (err) {
      console.error("Submission error:", err);
      alert("Failed to save log. Please check your inputs.");
    }
  };

  const handleDelete = async (log: LogRow) => {
    if (!window.confirm("Delete this session? This can't be undone.")) return;
    try {
      await editor.remove(log);
      setLogs((prev) => prev.filter((l) => l.id !== log.id));
    } catch (err) {
      console.error("Delete error:", err);
      alert("Failed to delete session.");
    }
  };

  const filteredLogs = filterLogsByRange(logs, range, (log) => log.datetime);
  const groupedLogsByLocation = groupLogsByLocation(
    filteredLogs,
    locations,
    (log) => (log.data.games as number) ?? 0,
  );

  return (
    <div className="flex flex-col md:flex-row gap-8 p-6">
      {/* Left Column */}
      <div className="flex-1 space-y-6">
        <h1 className="text-3xl font-bold">Log a Basketball Session</h1>
        <form
          onSubmit={handleSubmit}
          className="space-y-4 bg-slate-800 p-6 rounded-xl shadow-md"
        >
          {editor.editing && (
            <EditingBanner
              datetime={editor.editing.datetime}
              onNew={editor.startNew}
              onDelete={() => handleDelete(editor.editing!)}
            />
          )}
          <div>
            <label className="block mb-1">Date</label>
            <input
              type="datetime-local"
              className="w-full p-2 rounded bg-slate-700 text-white"
              value={datetime}
              onChange={(e) => setDatetime(e.target.value)}
            />
          </div>

          <div>
            <label className="block mb-1">Location</label>
            <select
              className="w-full p-2 rounded bg-slate-700 text-white"
              value={form.location}
              onChange={(e) => setForm({ ...form, location: e.target.value })}
            >
              <option value="">Select location...</option>
              {locations.map((loc) => (
                <option key={loc.id} value={loc.id}>
                  {loc.name}
                </option>
              ))}
            </select>

            <button
              type="button"
              className="mt-2 text-blue-400"
              onClick={() => setShowAddLocation((prev) => !prev)}
            >
              {showAddLocation ? "Cancel" : "+ Add new location"}
            </button>

            {showAddLocation && (
              <div className="mt-2 space-y-2">
                <LocationSearchInput
                  onSelect={(r) => {
                    setNewLocationName(r.shortName);
                    setNewLat(String(r.lat));
                    setNewLon(String(r.lon));
                  }}
                />
                <input
                  className="w-full p-2 rounded bg-slate-700 text-white"
                  placeholder="Location name"
                  value={newLocationName}
                  onChange={(e) => setNewLocationName(e.target.value)}
                />
                {newLat && newLon && (
                  <p className="text-xs text-gray-400">📍 {newLat}, {newLon}</p>
                )}
                <button
                  type="button"
                  onClick={addNewLocation}
                  className="bg-blue-500 px-3 py-1 rounded text-white w-full"
                >
                  Add New Location
                </button>
              </div>
            )}
          </div>

          <div>
            <label className="block mb-1">Duration (minutes)</label>
            <input
              type="number"
              className="w-full p-2 rounded bg-slate-700 text-white"
              value={form.duration_min}
              onChange={(e) =>
                setForm({ ...form, duration_min: parseInt(e.target.value || "0") })
              }
            />
          </div>

          <div>
            <label className="block mb-1">Games</label>
            <input
              type="number"
              className="w-full p-2 rounded bg-slate-700 text-white"
              value={form.games}
              onChange={(e) =>
                setForm({ ...form, games: parseInt(e.target.value || "0") })
              }
            />
          </div>

          <div>
            <label className="block mb-1">Players</label>
            <input
              type="number"
              className="w-full p-2 rounded bg-slate-700 text-white"
              value={form.players}
              onChange={(e) =>
                setForm({ ...form, players: parseInt(e.target.value || "0") })
              }
            />
          </div>

          <div>
            <label className="block mb-1">Notes</label>
            <textarea
              className="w-full p-2 rounded bg-slate-700 text-white"
              rows={3}
              value={form.notes}
              onChange={(e) => setForm({ ...form, notes: e.target.value })}
            />
          </div>
          <button
            type="submit"
            className="bg-blue-600 hover:bg-blue-700 text-white font-semibold py-2 px-4 rounded w-full"
          >
            Save Session
          </button>
        </form>

        {/* SESSION HISTORY */}
        <div className="bg-slate-800 rounded-xl p-4 max-h-[400px] overflow-y-auto shadow-md">
          <h2 className="text-xl font-semibold mb-2">Basketball Session History</h2>
          {loading ? (
            <p className="italic text-gray-400">Loading sessions...</p>
          ) : error ? (
            <p className="italic text-red-400">{error}</p>
          ) : logs.length === 0 ? (
            <p className="italic text-gray-400">No sessions logged yet.</p>
          ) : (
            <ul className="space-y-4">
              {logs
                .slice()
                .sort((a, b) => b.datetime.localeCompare(a.datetime))
                .map((log) => (
                  <li
                    key={log.id}
                    ref={(el) => {
                      cardRefs.current[log.id] = el;
                    }}
                    className={`border-b border-slate-600 pb-2 transition-shadow duration-300 ${
                      highlightedId === log.id ? "ring-2 ring-[#32CD32] rounded-lg" : ""
                    }`}
                  >
                    <div className="font-semibold text-white">
                      {format(new Date(log.datetime), "MMMM d, yyyy")}:{" "}
                      {locations.find((l) => l.id === log.location_id)?.name ||
                        "Unknown location"}
                    </div>
                    <div className="text-sm text-gray-300">
                      {log.data.duration_min} min ·{" "}
                      {log.data.games} games ·{" "}
                      {log.data.players} players
                    </div>
                    {log.data.notes && (
                      <div className="text-sm text-gray-400 mt-1 italic">
                        {log.data.notes}
                      </div>
                    )}
                    <LogRowActions onEdit={() => editor.startEdit(log)} onDelete={() => handleDelete(log)} />
                  </li>
                ))}
            </ul>
          )}
        </div>
      </div>

      {/* Right Column */}
      <div className="md:w-1/2 space-y-6">
        <h1 className="text-3xl font-bold">Basketball Statistics</h1>
        <StatisticsSection
          logs={logs}
          getDate={(log) => log.datetime}
          range={range}
          onRangeChange={setRange}
          computeStats={(filtered) => {
            const count = filtered.length || 1;

            const { totalMinutes, totalGames, totalPlayers } = filtered.reduce(
              (acc, l) => {
                acc.totalMinutes += l.data?.duration_min ?? 0;
                acc.totalGames += l.data?.games ?? 0;
                acc.totalPlayers += l.data?.players ?? 0;
                return acc;
              },
              { totalMinutes: 0, totalGames: 0, totalPlayers: 0 },
            );

            return [
              { label: "Total sessions", value: filtered.length },
              { label: "Total games", value: totalGames },
              { label: "Total hours", value: (totalMinutes / 60).toFixed(1) },
              {
                label: "Average duration (min)",
                value: (totalMinutes / count).toFixed(0),
              },
              {
                label: "Average players",
                value: (totalPlayers / count).toFixed(1),
              },
            ];
          }}
        />

        <div className="bg-slate-800 rounded-xl overflow-hidden shadow-md">
          <MapContainer
            style={{ height: "75vh", width: "100%" }}
            center={[39.5, -106.0]}
            zoom={7}
            scrollWheelZoom={true}
          >
            <TileLayer
              url="https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png"
              attribution="&copy; OpenStreetMap contributors"
            />
            {groupedLogsByLocation.map(({ name, coordinates, logs }) => (
              <Marker
                key={name}
                position={coordinates}
                eventHandlers={{
                  click: () => scrollToLog(logs[logs.length - 1].id),
                }}
              >
                <Tooltip direction="top">
                  <div className="text-sm">
                    <div className="font-semibold">{name}</div>
                    {logs.map((log) => (
                      <div key={log.id}>
                        {log.date} · {log.metric} games
                      </div>
                    ))}
                  </div>
                </Tooltip>
              </Marker>
            ))}

            <FitBoundsPoints
              points={locations.map((l) => [l.lat, l.lon] as LatLngExpression)}
            />
          </MapContainer>
        </div>
      </div>
    </div>
  );
}
