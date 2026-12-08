import { useState } from "react";
import { DEFAULT_LIFTS, MAX_LIFT_NAME, MAX_LIFTS, newLiftKey, unitFor } from "./lifts";
import type { LiftDef, LiftKind } from "./lifts";
import { errorMessage, toast } from "../../../lib/toast";

const smallButton = "bg-slate-700 px-2 py-1 rounded disabled:opacity-30 hover:bg-slate-600";
const input = "min-w-0 p-1 border rounded bg-slate-900";

// Editor for the list of lifts on the page: rename, reorder, set a goal,
// remove, add. Works on a draft and saves it in one go. Removing a lift only
// takes it off the page; sessions already logged keep their numbers, and
// re-adding a built-in lift brings its history back.
export default function EditLifts({
  lifts,
  onSave,
  onClose,
}: {
  lifts: LiftDef[];
  onSave: (lifts: LiftDef[]) => Promise<void>;
  onClose: () => void;
}) {
  const [draft, setDraft] = useState<LiftDef[]>(lifts);
  const [newName, setNewName] = useState("");
  const [newKind, setNewKind] = useState<LiftKind>("weighted");
  const [saving, setSaving] = useState(false);

  const update = (i: number, patch: Partial<LiftDef>) => setDraft(draft.map((l, j) => (j === i ? { ...l, ...patch } : l)));
  function move(i: number, delta: number) {
    const next = [...draft];
    [next[i], next[i + delta]] = [next[i + delta], next[i]];
    setDraft(next);
  }

  const missingDefaults = DEFAULT_LIFTS.filter((d) => !draft.some((l) => l.key === d.key));
  const full = draft.length >= MAX_LIFTS;

  function addCustom() {
    const name = newName.trim();
    if (!name) return;
    if (draft.some((l) => l.name.toLowerCase() === name.toLowerCase())) {
      toast.error(`You already have a lift called ${name}.`);
      return;
    }
    setDraft([...draft, { key: newLiftKey(name, draft.map((l) => l.key)), name, kind: newKind }]);
    setNewName("");
  }

  async function save() {
    if (draft.length === 0) return toast.error("Keep at least one lift.");
    if (draft.some((l) => !l.name.trim())) return toast.error("Every lift needs a name.");
    setSaving(true);
    try {
      await onSave(draft.map((l) => ({ ...l, name: l.name.trim() })));
      toast.success("Lifts saved.");
      onClose();
    } catch (err) {
      toast.error(errorMessage(err, "Couldn't save your lifts."));
    } finally {
      setSaving(false);
    }
  }

  return (
    <div className="p-4 border rounded shadow bg-slate-800 space-y-3">
      <h2 className="text-xl font-semibold">Your lifts</h2>
      <p className="text-sm text-gray-400">Removing a lift takes it off this page; sessions you already logged keep their numbers.</p>

      <ul className="space-y-2">
        {draft.map((lift, i) => (
          <li key={lift.key} className="flex flex-wrap items-center gap-2">
            <input
              value={lift.name}
              maxLength={MAX_LIFT_NAME}
              onChange={(e) => update(i, { name: e.target.value })}
              aria-label={`Name of lift ${i + 1}`}
              className={`${input} flex-1 basis-40`}
            />
            <label className="flex items-center gap-1 text-sm text-gray-300">
              Goal
              <input
                type="number"
                min={0}
                value={lift.goal ?? ""}
                onChange={(e) => update(i, { goal: e.target.value === "" ? undefined : Number(e.target.value) })}
                aria-label={`Goal for ${lift.name}`}
                className={`${input} w-20`}
              />
              {unitFor(lift.kind)}
            </label>
            <button type="button" onClick={() => move(i, -1)} disabled={i === 0} className={smallButton} aria-label={`Move ${lift.name} up`}>
              ↑
            </button>
            <button type="button" onClick={() => move(i, 1)} disabled={i === draft.length - 1} className={smallButton} aria-label={`Move ${lift.name} down`}>
              ↓
            </button>
            <button
              type="button"
              onClick={() => setDraft(draft.filter((_, j) => j !== i))}
              className="text-sm text-red-400 hover:underline"
              aria-label={`Remove ${lift.name}`}
            >
              Remove
            </button>
          </li>
        ))}
      </ul>

      {!full && (
        <div className="space-y-2 pt-2 border-t border-slate-700">
          <div className="flex flex-wrap items-center gap-2">
            <input
              value={newName}
              maxLength={MAX_LIFT_NAME}
              onChange={(e) => setNewName(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === "Enter") {
                  e.preventDefault();
                  addCustom();
                }
              }}
              placeholder="New lift name"
              aria-label="New lift name"
              className={`${input} flex-1 basis-40`}
            />
            <select value={newKind} onChange={(e) => setNewKind(e.target.value as LiftKind)} aria-label="New lift type" className={input}>
              <option value="weighted">Weighted (weight × reps)</option>
              <option value="bodyweight">Bodyweight (reps only)</option>
            </select>
            <button type="button" onClick={addCustom} disabled={!newName.trim()} className={smallButton}>
              Add lift
            </button>
          </div>
          {missingDefaults.length > 0 && (
            <div className="flex flex-wrap items-center gap-2 text-sm">
              <span className="text-gray-400">Bring back:</span>
              {missingDefaults.map((d) => (
                <button key={d.key} type="button" onClick={() => setDraft([...draft, d])} className="px-2 py-0.5 rounded-full border border-slate-600 bg-slate-700 hover:bg-slate-600">
                  + {d.name}
                </button>
              ))}
            </div>
          )}
        </div>
      )}

      <div className="flex gap-2 pt-2">
        <button type="button" onClick={save} disabled={saving} className="bg-blue-600 hover:bg-blue-500 text-white px-4 py-1.5 rounded disabled:opacity-40">
          {saving ? "Saving..." : "Save lifts"}
        </button>
        <button type="button" onClick={onClose} className={smallButton}>
          Cancel
        </button>
      </div>
    </div>
  );
}
