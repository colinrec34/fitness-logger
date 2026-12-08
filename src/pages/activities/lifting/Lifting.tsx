import { useState } from "react";
import { format } from "date-fns";

import { createLocation } from "../../../api/client";
import { useInvalidateLocations, useInvalidateLogs, useLocations, useLogs } from "../../../api/hooks";
import { useActivityId } from "../../../context/AuthContext";
import { errorMessage, toast } from "../../../lib/toast";
import { currentDatetimeLocal } from "../../../lib/datetimeLocal";
import LocationSearchInput from "../../../components/LocationSearchInput";
import { EditingBanner, LogRowActions } from "../../../components/LogEditControls";
import { useLogEditor } from "../../../lib/useLogEditor";

import EditLifts from "./EditLifts";
import LiftCard from "./LiftCard";
import LiftCharts from "./LiftCharts";
import {
  defaultForm,
  formError,
  formFromSection,
  lastSection,
  liftHistory,
  liftRecords,
  liftSection,
  sectionToStore,
  sessionStats,
  unitFor,
} from "./lifts";
import type { LiftDef, LiftForm } from "./lifts";
import { useLifts } from "./useLifts";
import type { LiftingLogData, LogRow } from "./types";

// Old rows may hold a lift under another key; it is rewritten under the
// current key when the session is saved.
const LEGACY_KEYS: Record<string, string> = { clean: "power" };

export default function Lifting() {
  const activityId = useActivityId("lifting");
  const { lifts, saveLifts } = useLifts();
  const logsQuery = useLogs<LiftingLogData>(activityId);
  const logs: LogRow[] = logsQuery.data ?? [];
  const locations = useLocations(activityId).data ?? [];
  const invalidateLogs = useInvalidateLogs();
  const invalidateLocations = useInvalidateLocations();

  const [datetime, setDatetime] = useState(currentDatetimeLocal);
  // Only the lifts the user has opened or changed; see formFor for the rest.
  const [forms, setForms] = useState<Record<string, LiftForm>>({});
  const [notes, setNotes] = useState("");
  const [saving, setSaving] = useState(false);
  const [editingLifts, setEditingLifts] = useState(false);

  // Location is optional (home workouts, older logs): "" means none.
  const [locationId, setLocationId] = useState("");
  const [showAddLocation, setShowAddLocation] = useState(false);
  const [newLocationName, setNewLocationName] = useState("");
  const [newLat, setNewLat] = useState("");
  const [newLon, setNewLon] = useState("");

  async function addNewLocation() {
    if (!newLocationName || !newLat || !newLon) {
      toast.error("Search for a place and give it a name first.");
      return;
    }
    try {
      const created = await createLocation({
        activity_id: activityId,
        name: newLocationName,
        lat: parseFloat(newLat),
        lon: parseFloat(newLon),
      });
      await invalidateLocations();
      setLocationId(created.id);
      setNewLocationName("");
      setNewLat("");
      setNewLon("");
      setShowAddLocation(false);
    } catch (err) {
      toast.error(errorMessage(err, "Couldn't add the location."));
    }
  }

  // Picking a day that already has a session loads it for editing.
  const editor = useLogEditor<LogRow>({
    activityId,
    datetime,
    setDatetime,
    onLoad: (log) => {
      // The session's lifts come from the log itself (see formFor).
      setForms({});
      setNotes(log.data.notes ?? "");
      setLocationId(log.location_id ?? "");
    },
    onReset: () => {
      setForms({});
      setNotes("");
      setLocationId("");
    },
  });
  const editingId = editor.editing?.id;

  const lastFor = (def: LiftDef) => lastSection(logs, def, editingId);
  // A lift the user hasn't touched shows what the session being edited holds
  // for it, and otherwise starts (collapsed) from what they did last time.
  function formFor(def: LiftDef): LiftForm {
    if (forms[def.key]) return forms[def.key];
    const stored = editor.editing && liftSection(editor.editing.data, def);
    if (stored) return formFromSection(stored, true);
    const last = lastFor(def);
    return last ? formFromSection(last.section, false) : defaultForm(def);
  }

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!activityId) return;

    const included = lifts.filter((def) => formFor(def).included);
    if (included.length === 0) {
      toast.error("Choose at least one lift to log.");
      return;
    }
    const problem = included.map((def) => formError(def, formFor(def))).find(Boolean);
    if (problem) {
      toast.error(problem);
      return;
    }

    // Start from what the session already holds so lifts that are no longer
    // on the page keep their data, then rewrite the lifts that are.
    const data: LiftingLogData = { ...(editor.editing?.data ?? {}) };
    for (const def of lifts) {
      delete data[def.key];
      if (LEGACY_KEYS[def.key]) delete data[LEGACY_KEYS[def.key]];
    }
    for (const def of included) data[def.key] = sectionToStore(def, formFor(def));
    data.notes = notes;

    // Bests before this session, to call out new records.
    const before = logs.filter((l) => l.id !== editingId);
    const records = included.flatMap((def) => {
      const best = liftRecords(liftHistory(before, def)).best;
      const section = liftSection(data, def);
      const now = section ? sessionStats(section, def.kind).value : 0;
      return best && now > best.value ? [`${def.name} ${now} ${unitFor(def.kind)}`] : [];
    });

    const wasEditing = !!editor.editing;
    setSaving(true);
    try {
      await editor.save({ datetime, location_id: locationId || null, data });
      await invalidateLogs();
      toast.success(
        (wasEditing ? "Lifting session updated." : "Lifting session logged.") + (records.length ? ` New record: ${records.join(", ")}.` : "")
      );
    } catch (err) {
      toast.error(errorMessage(err, "Failed to save the session."));
    } finally {
      setSaving(false);
    }
  };

  const handleDelete = async (log: LogRow) => {
    if (!window.confirm("Delete this session? This can't be undone.")) return;
    try {
      await editor.remove(log);
      await invalidateLogs();
      toast.success("Session deleted.");
    } catch (err) {
      toast.error(errorMessage(err, "Failed to delete the session."));
    }
  };

  const summary = (log: LogRow) =>
    lifts
      .flatMap((def) => {
        const section = liftSection(log.data, def);
        return section ? [`${def.name}: ${sessionStats(section, def.kind).value} ${unitFor(def.kind)}`] : [];
      })
      .join(" · ");

  return (
    <div className="grid grid-cols-1 xl:grid-cols-2 gap-8">
      {/* LEFT COLUMN: entry form and history */}
      <div>
        <div className="flex items-center justify-between gap-2 mb-4">
          <h1 className="text-3xl font-bold">Log Lifting Session</h1>
          {!editingLifts && (
            <button type="button" onClick={() => setEditingLifts(true)} className="text-sm text-blue-400 hover:underline shrink-0">
              Edit lifts
            </button>
          )}
        </div>

        {editingLifts && (
          <div className="mb-6">
            <EditLifts lifts={lifts} onSave={saveLifts} onClose={() => setEditingLifts(false)} />
          </div>
        )}

        <form onSubmit={handleSubmit} className="space-y-6">
          {editor.editing && (
            <EditingBanner datetime={editor.editing.datetime} onNew={editor.startNew} onDelete={() => handleDelete(editor.editing!)} />
          )}
          <input
            type="datetime-local"
            value={datetime}
            onChange={(e) => setDatetime(e.target.value)}
            aria-label="Date and time"
            className="p-2 border"
            required
          />

          {/* LOCATION (optional) */}
          <div className="p-4 border rounded shadow bg-slate-800">
            <label className="block font-semibold mb-1">Location</label>
            <select className="w-full p-2 border rounded bg-slate-900" value={locationId} onChange={(e) => setLocationId(e.target.value)}>
              <option value="">No location</option>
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
                    setNewLat(String(r.lat));
                    setNewLon(String(r.lon));
                  }}
                />
                <input
                  className="w-full p-2 border rounded bg-slate-900"
                  placeholder="Location name"
                  value={newLocationName}
                  onChange={(e) => setNewLocationName(e.target.value)}
                />
                {newLat && newLon && (
                  <p className="text-xs text-gray-400">
                    📍 {newLat}, {newLon}
                  </p>
                )}
                <button type="button" onClick={addNewLocation} className="bg-blue-500 px-3 py-1 rounded text-white w-full">
                  Add New Location
                </button>
              </div>
            )}
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-4 items-start">
            {lifts.map((def) => (
              <LiftCard
                key={def.key}
                def={def}
                form={formFor(def)}
                last={lastFor(def)}
                onChange={(form) => setForms((prev) => ({ ...prev, [def.key]: form }))}
              />
            ))}
          </div>

          <div className="p-4 border rounded shadow bg-slate-800">
            <label className="block font-semibold mb-1">Notes</label>
            <textarea
              className="w-full p-2 border rounded bg-slate-900"
              rows={4}
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              placeholder="Optional notes..."
            />
          </div>

          <button
            type="submit"
            disabled={saving}
            className="bg-blue-600 hover:bg-blue-700 disabled:opacity-50 text-white px-6 py-3 rounded font-semibold"
          >
            {saving ? "Saving..." : editor.editing ? "Update Session" : "Save Session"}
          </button>
        </form>

        {/* Session History */}
        <div className="bg-slate-800 rounded-xl p-4 mt-6 max-h-[800px] overflow-y-auto shadow-md">
          <h2 className="text-xl font-semibold mb-2">Lifting Session History</h2>
          {logsQuery.isPending ? (
            <p className="italic text-gray-400">Loading sessions...</p>
          ) : logsQuery.isError ? (
            <p className="italic text-red-400">Failed to load lifting data. Please refresh.</p>
          ) : logs.length === 0 ? (
            <p className="italic text-gray-400">No sessions logged yet.</p>
          ) : (
            <ul className="space-y-4">
              {logs
                .slice()
                .sort((a, b) => b.datetime.localeCompare(a.datetime))
                .map((log) => {
                  const place = locations.find((l) => l.id === log.location_id)?.name;
                  return (
                    <li key={log.id} className="border-b border-slate-600 pb-2">
                      <div className="font-semibold text-white">
                        {format(new Date(log.datetime), "MMMM d, yyyy")}
                        {place && `: ${place}`}
                      </div>
                      <div className="text-sm text-gray-300">{summary(log)}</div>
                      {log.data.notes && <div className="text-sm text-gray-400 mt-1 italic">{log.data.notes}</div>}
                      <LogRowActions onEdit={() => editor.startEdit(log)} onDelete={() => handleDelete(log)} />
                    </li>
                  );
                })}
            </ul>
          )}
        </div>
      </div>

      {/* RIGHT COLUMN: charts */}
      <div>
        <h1 className="text-3xl font-bold mb-6">Performance Charts</h1>
        <LiftCharts lifts={lifts} logs={logs} />
      </div>
    </div>
  );
}
