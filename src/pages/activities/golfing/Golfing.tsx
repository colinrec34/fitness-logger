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



function resizePars(pars: number[], holes: number): number[] {
  const next = pars.slice(0, holes);
  while (next.length < holes) next.push(4);
  return next;
}


function ParsGrid({
  pars,
  onChange,
  min = 3,
  max = 6,
}: {
  pars: number[];
  onChange: (index: number, value: number) => void;
  min?: number;
  max?: number;
}) {
  return (
    <div className="grid grid-cols-6 gap-1">
      {pars.map((p, i) => (
        <div key={i} className="flex flex-col items-center">
          <span className="text-[10px] text-gray-400">{i + 1}</span>
          <input
            type="number"
            min={min}
            max={max}
            className="w-full p-1 rounded bg-slate-700 text-white text-center text-sm"
            value={p}
            onChange={(e) => onChange(i, parseInt(e.target.value || "0") || 0)}
          />
        </div>
      ))}
    </div>
  );
}

// Pads/truncates a per-hole score list to match the pars list, defaulting
// any newly-added hole's score to that hole's par (a reasonable starting
// guess to edit from, rather than always 0).
function resizeScores(scores: number[], pars: number[]): number[] {
  const next = scores.slice(0, pars.length);
  while (next.length < pars.length) next.push(pars[next.length] ?? 4);
  return next;
}

export default function Golfing() {
  const { user } = useAuth();
  const activityId = useActivityId("golfing");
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
  const [newHoles, setNewHoles] = useState(18);
  const [newPars, setNewPars] = useState<number[]>(Array(18).fill(4));

  const [showScorecard, setShowScorecard] = useState(false);
  const [logPars, setLogPars] = useState<number[]>(Array(18).fill(4));
  const [logHoleScores, setLogHoleScores] = useState<number[]>(Array(18).fill(4));


  const [showEditCourse, setShowEditCourse] = useState(false);
  const [editHoles, setEditHoles] = useState(18);
  const [editPars, setEditPars] = useState<number[]>(Array(18).fill(4));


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
    holes: 9,
    score: 0,
    players: 2,
    notes: "",
  });

  const selectedLocation = locations.find((l) => l.id === form.location);


  function openScorecard() {
    const holes = form.holes || selectedLocation?.data?.holes || 18;
    const pars =
      selectedLocation?.data?.pars?.length === holes
        ? selectedLocation.data.pars
        : resizePars(logPars, holes);
    setLogPars(pars);
    setLogHoleScores((prev) => resizeScores(prev, pars));
    setShowScorecard(true);
  }

  // Keep the scorecard grid's length in sync if "Holes" changes while it's open.
  useEffect(() => {
    if (!showScorecard) return;
    setLogPars((prev) => resizePars(prev, form.holes || 0));
  }, [form.holes, showScorecard]);

  useEffect(() => {
    if (!showScorecard) return;
    setLogHoleScores((prev) => resizeScores(prev, logPars));
  }, [logPars, showScorecard]);

  // The total score field mirrors the scorecard's sum while it's open, so
  // they can never disagree.
  useEffect(() => {
    if (!showScorecard) return;
    const total = logHoleScores.reduce((a, b) => a + b, 0);
    setForm((f) => (f.score === total ? f : { ...f, score: total }));
  }, [logHoleScores, showScorecard]);

  useEffect(() => {
    const loc = locations.find((l) => l.id === form.location);
    if (!loc?.data?.holes || form.holes) return;
    setForm((f) => (f.holes ? f : { ...f, holes: loc.data!.holes! }));
    // Only re-run when the course changes, not on every holes edit.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [form.location, locations]);


  async function refetchLocations() {
    if (!user) return;
    const { data } = await supabase
      .from("locations")
      .select("*")
      .eq("user_id", user.id)
      .eq("activity_id", activityId);
    if (data) setLocations(data);
  }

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
        data: { holes: newHoles, pars: newPars },
      });

      if (error) throw error;

      setForm((f) => ({ ...f, location: created?.id ?? "", holes: newHoles }));
      setNewLocationName("");
      setNewLat("");
      setNewLon("");
      setNewHoles(18);
      setNewPars(Array(18).fill(4));
      setShowAddLocation(false);
      await refetchLocations();
    } catch (err) {
      console.error("Failed to add location:", err);
      alert(err instanceof Error ? err.message : "Error adding location.");
    }
  }

  function openEditCourse() {
    if (!selectedLocation) return;
    const holes = selectedLocation.data?.holes ?? 18;
    setEditHoles(holes);
    setEditPars(resizePars(selectedLocation.data?.pars ?? [], holes));
    setShowEditCourse(true);
  }

  async function saveCourseInfo() {
    if (!selectedLocation) return;
    try {
      const { error } = await supabase
        .from("locations")
        .update({ data: { holes: editHoles, pars: editPars } })
        .eq("id", selectedLocation.id);
      if (error) throw error;

      setShowEditCourse(false);
      setForm((f) => (f.holes ? f : { ...f, holes: editHoles }));
      await refetchLocations();
    } catch (err) {
      console.error("Failed to save course info:", err);
      alert(err instanceof Error ? err.message : "Error saving course info.");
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
        setError("Failed to load Golf sessions. Please refresh.");
        setLogs([]);
      } else if (data) {
        setLogs(data);
      }
      setLoading(false);
    }
    fetchAllLogs();
  }, [user, activityId]);

  // Picking a day that already has a round loads it for editing.
  const editor = useLogEditor<LogRow>({
    activityId,
    datetime,
    setDatetime,
    onLoad: (log) => {
      setForm({
        location: log.location_id ?? "",
        holes: log.data?.holes || 0,
        score: log.data?.score || 0,
        players: log.data?.players || 0,
        notes: log.data?.notes || "",
      });
      const hs = log.data?.holeScores;
      if (hs?.length) {
        setLogPars(hs.map((h) => h.par ?? 4));
        setLogHoleScores(hs.map((h) => h.strokes));
        setShowScorecard(true);
      } else {
        setShowScorecard(false);
      }
    },
    onReset: () => {
      setForm({ location: "", holes: 0, score: 0, players: 0, notes: "" });
      setShowScorecard(false);
    },
  });

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!user) return;
    if (!form.location) {
      alert("Please select a course.");
      return;
    }

    try {
      // Rounds recorded with live GPS tracking (parked on the
      // feature/golf-live-tracking branch) carry per-hole shot data this form
      // doesn't show; keep it attached when such a round is edited here.
      const existing = editor.editing?.data.holeScores;
      const useScorecard = showScorecard && logHoleScores.length === form.holes;
      const holeScores = useScorecard
        ? logHoleScores.map((strokes, i) => ({
            hole: i + 1,
            par: logPars[i],
            strokes,
            ...(existing?.[i]?.shots?.length ? { shots: existing[i].shots } : {}),
          }))
        : existing?.some((h) => h.shots?.length)
          ? existing
          : undefined;

      await editor.save({
        datetime,
        location_id: form.location,
        data: {
          holes: form.holes,
          score: form.score,
          players: form.players,
          notes: form.notes,
          ...(holeScores ? { holeScores } : {}),
        },
      });

      alert("Golf session logged!");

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
    if (!window.confirm("Delete this round? This can't be undone.")) return;
    try {
      await editor.remove(log);
      setLogs((prev) => prev.filter((l) => l.id !== log.id));
    } catch (err) {
      console.error("Delete error:", err);
      alert("Failed to delete round.");
    }
  };

  const filteredLogs = filterLogsByRange(logs, range, (log) => log.datetime);
  const groupedLogsByLocation = groupLogsByLocation(
    filteredLogs,
    locations,
    (log) => (log.data.holes as number) ?? 0,
  );


  return (
    <div className="flex flex-col md:flex-row gap-8 p-6">
      {/* Left Column */}
      <div className="flex-1 space-y-6">
        <h1 className="text-3xl font-bold">Golf</h1>


        <div className="bg-slate-800 p-6 rounded-xl shadow-md space-y-2">
          <label className="block mb-1">Course</label>
          <select
            className="w-full p-2 rounded bg-slate-700 text-white"
            value={form.location}
            onChange={(e) => {
              setForm({ ...form, location: e.target.value });
              setShowEditCourse(false);
            }}
          >
            <option value="">Select location...</option>
            {locations.map((loc) => (
              <option key={loc.id} value={loc.id}>
                {loc.name}
              </option>
            ))}
          </select>

          <div className="flex gap-4">
            <button
              type="button"
              className="text-blue-400"
              onClick={() => setShowAddLocation((prev) => !prev)}
            >
              {showAddLocation ? "Cancel" : "+ Add new location"}
            </button>
            {selectedLocation && (
              <button
                type="button"
                className="text-blue-400"
                onClick={() => (showEditCourse ? setShowEditCourse(false) : openEditCourse())}
              >
                {showEditCourse ? "Cancel" : "Edit course info"}
              </button>
            )}
          </div>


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
              <div>
                <label className="block mb-1 text-sm">Holes</label>
                <input
                  type="number"
                  min={1}
                  max={36}
                  className="w-full p-2 rounded bg-slate-700 text-white"
                  value={newHoles}
                  onChange={(e) => {
                    const h = parseInt(e.target.value || "0") || 0;
                    setNewHoles(h);
                    setNewPars((prev) => resizePars(prev, h));
                  }}
                />
              </div>
              <div>
                <label className="block mb-1 text-sm">Par per hole</label>
                <ParsGrid
                  pars={newPars}
                  onChange={(i, v) =>
                    setNewPars((prev) => prev.map((x, idx) => (idx === i ? v : x)))
                  }
                />
              </div>
              <button
                type="button"
                onClick={addNewLocation}
                className="bg-blue-500 px-3 py-1 rounded text-white w-full"
              >
                Add New Location
              </button>
            </div>
          )}

          {showEditCourse && selectedLocation && (
            <div className="mt-2 space-y-2">
              <div>
                <label className="block mb-1 text-sm">Holes</label>
                <input
                  type="number"
                  min={1}
                  max={36}
                  className="w-full p-2 rounded bg-slate-700 text-white"
                  value={editHoles}
                  onChange={(e) => {
                    const h = parseInt(e.target.value || "0") || 0;
                    setEditHoles(h);
                    setEditPars((prev) => resizePars(prev, h));
                  }}
                />
              </div>
              <div>
                <label className="block mb-1 text-sm">Par per hole</label>
                <ParsGrid
                  pars={editPars}
                  onChange={(i, v) =>
                    setEditPars((prev) => prev.map((x, idx) => (idx === i ? v : x)))
                  }
                />
              </div>
              <button
                type="button"
                onClick={saveCourseInfo}
                className="bg-blue-500 px-3 py-1 rounded text-white w-full"
              >
                Save Course Info
              </button>
            </div>
          )}
        </div>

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
              <label className="block mb-1">Holes</label>
              <input
                type="number"
                className="w-full p-2 rounded bg-slate-700 text-white"
                value={form.holes}
                onChange={(e) =>
                  setForm({ ...form, holes: parseInt(e.target.value || "0") })
                }
              />
            </div>

            <div>
              <div className="flex items-center justify-between mb-1">
                <label className="block">Score</label>
                <button
                  type="button"
                  className="text-blue-400 text-sm"
                  onClick={() => (showScorecard ? setShowScorecard(false) : openScorecard())}
                >
                  {showScorecard ? "Hide scorecard" : "Enter scorecard by hole"}
                </button>
              </div>
              <input
                type="number"
                className="w-full p-2 rounded bg-slate-700 text-white disabled:opacity-60"
                value={form.score}
                disabled={showScorecard}
                onChange={(e) =>
                  setForm({ ...form, score: parseInt(e.target.value || "0") })
                }
              />
              {showScorecard && (
                <div className="mt-2 space-y-2">
                  <div>
                    <label className="block mb-1 text-xs text-gray-400">Par per hole</label>
                    <ParsGrid
                      pars={logPars}
                      onChange={(i, v) =>
                        setLogPars((prev) => prev.map((x, idx) => (idx === i ? v : x)))
                      }
                    />
                  </div>
                  <div>
                    <label className="block mb-1 text-xs text-gray-400">Your score per hole</label>
                    <ParsGrid
                      pars={logHoleScores}
                      min={1}
                      max={15}
                      onChange={(i, v) =>
                        setLogHoleScores((prev) => prev.map((x, idx) => (idx === i ? v : x)))
                      }
                    />
                  </div>
                  <p className="text-xs text-gray-400">
                    {(() => {
                      const total = logHoleScores.reduce((a, b) => a + b, 0);
                      const totalPar = logPars.reduce((a, b) => a + b, 0);
                      const diff = total - totalPar;
                      return `Total: ${total} (${diff >= 0 ? "+" : ""}${diff} vs par)`;
                    })()}
                  </p>
                </div>
              )}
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
          <h2 className="text-xl font-semibold mb-2">Golf Session History</h2>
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
                      {log.data.holes} holes ·{" "}
                      {log.data.score?.toLocaleString()} strokes ·{" "}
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
        <h1 className="text-3xl font-bold">Golf Statistics</h1>
        <StatisticsSection
          logs={logs}
          getDate={(log) => log.datetime}
          range={range}
          onRangeChange={setRange}
          computeStats={(filtered) => {
            const count = filtered.length || 1;

            const {
              totalHoles,
              totalScore,
              totalPlayers,
              nineHoleCount,
              eighteenHoleCount,
            } = filtered.reduce(
              (acc, l) => {
                const holes = l.data?.holes ?? 0;
                const score = l.data?.score ?? 0;
                const players = l.data?.players ?? 0;

                acc.totalHoles += holes;
                acc.totalScore += score;
                acc.totalPlayers += players;

                if (holes === 9) acc.nineHoleCount += 1;
                if (holes === 18) acc.eighteenHoleCount += 1;

                return acc;
              },
              {
                totalHoles: 0,
                totalScore: 0,
                totalPlayers: 0,
                nineHoleCount: 0,
                eighteenHoleCount: 0,
              },
            );

            const parRounds = filtered.filter(
              (l) =>
                Array.isArray(l.data?.holeScores) &&
                l.data.holeScores.length > 0 &&
                l.data.holeScores.every((h) => h.par != null),
            );
            const avgVsPar = parRounds.length
              ? parRounds.reduce(
                  (sum, l) =>
                    sum +
                    l.data.holeScores!.reduce(
                      (s, h) => s + (h.strokes - (h.par ?? h.strokes)),
                      0,
                    ),
                  0,
                ) / parRounds.length
              : null;

            const stats = [
              { label: "Total rounds", value: filtered.length },
              { label: "9-hole sessions", value: nineHoleCount },
              { label: "18-hole sessions", value: eighteenHoleCount },
              {
                label: "Total holes",
                value: (totalHoles),
              },
              {
                label: "Average Score",
                value: (totalScore / count).toFixed(1),
              },
              {
                label: "Average Players",
                value: (totalPlayers / count).toFixed(1),
              },
            ];

            if (avgVsPar !== null) {
              stats.push({
                label: "Avg Score vs Par",
                value: `${avgVsPar >= 0 ? "+" : ""}${avgVsPar.toFixed(1)}`,
              });
            }


            return stats;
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
                        {log.date} · {log.metric} holes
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
