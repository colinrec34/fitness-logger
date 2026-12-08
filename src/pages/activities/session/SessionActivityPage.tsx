import { useEffect, useRef, useState } from "react";
import type { ReactNode } from "react";
import type { LatLngExpression } from "leaflet";
import { format } from "date-fns";
import { MapContainer, TileLayer, Marker, Tooltip } from "react-leaflet";
import "../../../lib/leafletIconFix";

import { createLocation } from "../../../api/client";
import type { LocationRow } from "../../../api/client";
import { useInvalidateLocations, useInvalidateLogs, useLocations, useLogs } from "../../../api/hooks";
import { useActivityId } from "../../../context/AuthContext";
import { currentDatetimeLocal } from "../../../lib/datetimeLocal";
import { groupLogsByLocation, FitBoundsPoints } from "../../../lib/locationUtils";
import { errorMessage, toast } from "../../../lib/toast";
import { useLogEditor } from "../../../lib/useLogEditor";
import StatisticsSection from "../../../components/StatisticsSection";
import LocationSearchInput from "../../../components/LocationSearchInput";
import { EditingBanner, LogRowActions } from "../../../components/LogEditControls";
import { filterLogsByRange, type TimeRange } from "../../../components/TimeRangeFilter";

import { initialValues, num, valuesFromLog } from "./config";
import type { FieldDef, FieldValue, SessionConfig, SessionData, SessionLog, SessionValues } from "./config";

const inputClass = "w-full p-2 rounded bg-slate-700 text-white";

// Form state for a session page. Lives outside the page component so an
// activity with extra UI (golf) can read and drive the same values.
export function useSessionForm(config: SessionConfig) {
  const [datetime, setDatetime] = useState(currentDatetimeLocal);
  const [locationId, setLocationId] = useState("");
  const [values, setValues] = useState<SessionValues>(() => initialValues(config));
  const [notes, setNotes] = useState("");
  const setValue = (key: string, value: FieldValue) => setValues((prev) => ({ ...prev, [key]: value }));
  return { datetime, setDatetime, locationId, setLocationId, values, setValues, setValue, notes, setNotes };
}
export type SessionForm = ReturnType<typeof useSessionForm>;

// Hooks for activity-specific additions to the shared page.
export interface SessionExtension {
  // Custom control for a field; return undefined to use the default input.
  renderField?: (field: FieldDef) => ReactNode | undefined;
  // Rendered under the location select (e.g. golf's course editor).
  locationPanel?: ReactNode;
  // Extra inputs in the "add new location" panel, and the `data` to store.
  newLocationExtra?: ReactNode;
  newLocationData?: () => unknown;
  onLocationAdded?: (location: LocationRow) => void;
  // Final say over the saved `data` (receives the log being edited, if any).
  buildData?: (data: SessionData, editing: SessionLog | null) => SessionData;
  onLoad?: (log: SessionLog) => void;
  onReset?: () => void;
}

export default function SessionActivityPage({
  config,
  form,
  ext = {},
}: {
  config: SessionConfig;
  form: SessionForm;
  ext?: SessionExtension;
}) {
  const activityId = useActivityId(config.slug);
  const { datetime, setDatetime, locationId, setLocationId, values, setValues, setValue, notes, setNotes } = form;

  const logsQuery = useLogs<SessionData>(activityId);
  const locationsQuery = useLocations(activityId);
  const logs = logsQuery.data ?? [];
  const locations = locationsQuery.data ?? [];
  const invalidateLogs = useInvalidateLogs();
  const invalidateLocations = useInvalidateLocations();

  const [range, setRange] = useState<TimeRange>("Max");
  const [saving, setSaving] = useState(false);

  const [showAddLocation, setShowAddLocation] = useState(false);
  const [newLocationName, setNewLocationName] = useState("");
  const [newCoords, setNewCoords] = useState<{ lat: number; lon: number } | null>(null);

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

  // Picking a day that already has a session loads it for editing.
  const editor = useLogEditor<SessionLog>({
    activityId,
    datetime,
    setDatetime,
    onLoad: (log) => {
      setLocationId(log.location_id ?? "");
      setValues(valuesFromLog(config, log.data ?? {}));
      setNotes(log.data?.notes ?? "");
      ext.onLoad?.(log);
    },
    onReset: () => {
      setValues(initialValues(config));
      setNotes("");
      ext.onReset?.();
    },
  });

  async function addNewLocation() {
    if (!newLocationName.trim() || !newCoords) {
      toast.error("Search for a place and give it a name first.");
      return;
    }
    try {
      const created = await createLocation({
        activity_id: activityId,
        name: newLocationName.trim(),
        lat: newCoords.lat,
        lon: newCoords.lon,
        ...(ext.newLocationData ? { data: ext.newLocationData() } : {}),
      });
      await invalidateLocations();
      setLocationId(created.id);
      ext.onLocationAdded?.(created);
      setNewLocationName("");
      setNewCoords(null);
      setShowAddLocation(false);
    } catch (err) {
      toast.error(errorMessage(err, "Couldn't add the location."));
    }
  }

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (!locationId) {
      toast.error("Please select a location.");
      return;
    }
    setSaving(true);
    try {
      const wasEditing = !!editor.editing;
      const base: SessionData = { ...values, notes };
      const data = ext.buildData ? ext.buildData(base, editor.editing) : base;
      await editor.save({ datetime, location_id: locationId, data });
      await invalidateLogs();
      toast.success(wasEditing ? `${config.name} session updated.` : `${config.name} session logged.`);
    } catch (err) {
      toast.error(errorMessage(err, "Failed to save the session."));
    } finally {
      setSaving(false);
    }
  }

  async function handleDelete(log: SessionLog) {
    if (!window.confirm("Delete this session? This can't be undone.")) return;
    try {
      await editor.remove(log);
      await invalidateLogs();
      toast.success("Session deleted.");
    } catch (err) {
      toast.error(errorMessage(err, "Failed to delete the session."));
    }
  }

  const filteredLogs = filterLogsByRange(logs, range, (log) => log.datetime);
  const groupedLogsByLocation = groupLogsByLocation(
    filteredLogs.map((l) => ({ ...l, location_id: l.location_id ?? undefined })),
    locations,
    (log) => num(log.data, config.mapMetric.key)
  );

  // "Repeat last session": same place and numbers as the most recent one,
  // for now. Notes (and anything an extension adds, like a scorecard) start fresh.
  const lastLog = logs.reduce<SessionLog | null>((latest, l) => (!latest || l.datetime > latest.datetime ? l : latest), null);
  function repeatLast() {
    if (!lastLog) return;
    setLocationId(lastLog.location_id ?? "");
    setValues(valuesFromLog(config, lastLog.data ?? {}));
    toast.success("Filled in from your last session. Adjust and save.");
  }

  function defaultField(field: FieldDef) {
    return (
      <input
        type={field.type}
        className={inputClass}
        value={values[field.key] ?? ""}
        onChange={(e) =>
          setValue(field.key, field.type === "number" ? parseInt(e.target.value || "0") || 0 : e.target.value)
        }
      />
    );
  }

  return (
    <div className="flex flex-col md:flex-row gap-8 p-2 sm:p-6">
      {/* Left column: form + history */}
      <div className="flex-1 space-y-6">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <h1 className="text-3xl font-bold">Log a {config.name} Session</h1>
          {lastLog && !editor.editing && (
            <button type="button" onClick={repeatLast} className="bg-slate-700 hover:bg-slate-600 text-white text-sm px-3 py-2 rounded">
              ↻ Repeat last session
            </button>
          )}
        </div>
        <form onSubmit={handleSubmit} className="space-y-4 bg-slate-800 p-6 rounded-xl shadow-md">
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
              className={inputClass}
              value={datetime}
              onChange={(e) => setDatetime(e.target.value)}
              required
            />
          </div>

          <div>
            <label className="block mb-1">Location</label>
            <select className={inputClass} value={locationId} onChange={(e) => setLocationId(e.target.value)}>
              <option value="">Select location...</option>
              {locations.map((loc) => (
                <option key={loc.id} value={loc.id}>
                  {loc.name}
                </option>
              ))}
            </select>

            <button type="button" className="mt-2 text-blue-400" onClick={() => setShowAddLocation((prev) => !prev)}>
              {showAddLocation ? "Cancel" : "+ Add new location"}
            </button>

            {showAddLocation && (
              <div className="mt-2 space-y-2">
                <LocationSearchInput
                  onSelect={(r) => {
                    setNewLocationName(r.shortName);
                    setNewCoords({ lat: r.lat, lon: r.lon });
                  }}
                />
                <input
                  className={inputClass}
                  placeholder="Location name"
                  value={newLocationName}
                  onChange={(e) => setNewLocationName(e.target.value)}
                />
                {newCoords && (
                  <p className="text-xs text-gray-400">
                    📍 {newCoords.lat}, {newCoords.lon}
                  </p>
                )}
                {ext.newLocationExtra}
                <button type="button" onClick={addNewLocation} className="bg-blue-500 px-3 py-1 rounded text-white w-full">
                  Add New Location
                </button>
              </div>
            )}

            {ext.locationPanel}
          </div>

          {config.fields.map((field) => (
            <div key={field.key}>{ext.renderField?.(field) ?? (
              <>
                <label className="block mb-1">{field.label}</label>
                {defaultField(field)}
              </>
            )}</div>
          ))}

          <div>
            <label className="block mb-1">Notes</label>
            <textarea className={inputClass} rows={3} value={notes} onChange={(e) => setNotes(e.target.value)} />
          </div>
          <button
            type="submit"
            disabled={saving}
            className="bg-blue-600 hover:bg-blue-700 disabled:opacity-50 text-white font-semibold py-2 px-4 rounded w-full"
          >
            {saving ? "Saving..." : editor.editing ? "Update Session" : "Save Session"}
          </button>
        </form>

        <div className="bg-slate-800 rounded-xl p-4 max-h-[400px] overflow-y-auto shadow-md">
          <h2 className="text-xl font-semibold mb-2">{config.name} Session History</h2>
          {logsQuery.isPending ? (
            <p className="italic text-gray-400">Loading sessions...</p>
          ) : logsQuery.isError ? (
            <p className="italic text-red-400">Failed to load {config.name} sessions. Please refresh.</p>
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
                      {locations.find((l) => l.id === log.location_id)?.name || "Unknown location"}
                    </div>
                    <div className="text-sm text-gray-300">{config.summary(log.data ?? {})}</div>
                    {log.data?.notes && <div className="text-sm text-gray-400 mt-1 italic">{log.data.notes}</div>}
                    <LogRowActions onEdit={() => editor.startEdit(log)} onDelete={() => handleDelete(log)} />
                  </li>
                ))}
            </ul>
          )}
        </div>
      </div>

      {/* Right column: stats + map */}
      <div className="md:w-1/2 space-y-6">
        <h1 className="text-3xl font-bold">{config.name} Statistics</h1>
        <StatisticsSection
          logs={logs}
          getDate={(log) => log.datetime}
          range={range}
          onRangeChange={setRange}
          computeStats={config.stats}
        />

        <div className="bg-slate-800 rounded-xl overflow-hidden shadow-md">
          <MapContainer style={{ height: "75vh", width: "100%" }} center={config.mapCenter} zoom={config.mapZoom} scrollWheelZoom={true}>
            <TileLayer
              url="https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png"
              attribution="&copy; OpenStreetMap contributors"
            />
            {groupedLogsByLocation.map(({ name, coordinates, logs }) => (
              <Marker
                key={name}
                position={coordinates}
                eventHandlers={{ click: () => scrollToLog(logs[logs.length - 1].id) }}
              >
                <Tooltip direction="top">
                  <div className="text-sm">
                    <div className="font-semibold">{name}</div>
                    {logs.map((log) => (
                      <div key={log.id}>
                        {log.date} · {log.metric} {config.mapMetric.unit}
                      </div>
                    ))}
                  </div>
                </Tooltip>
              </Marker>
            ))}
            <FitBoundsPoints points={locations.map((l) => [l.lat, l.lon] as LatLngExpression)} />
          </MapContainer>
        </div>
      </div>
    </div>
  );
}

// A plain session page with no activity-specific extras.
export function SessionPage({ config }: { config: SessionConfig }) {
  const form = useSessionForm(config);
  return <SessionActivityPage config={config} form={form} />;
}
