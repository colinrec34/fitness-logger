import { format } from "date-fns";
import { blankRow, describeWork } from "./lifts";
import type { LiftDef, LiftForm, SetRow } from "./lifts";
import type { LiftSection } from "./types";

type Group = "warmup" | "work";

const input = "w-full min-w-0 p-1 border rounded bg-slate-900";

function SetRows({
  def,
  label,
  rows,
  onChange,
}: {
  def: LiftDef;
  label: string;
  rows: SetRow[];
  onChange: (rows: SetRow[]) => void;
}) {
  const weighted = def.kind === "weighted";
  const fields: (keyof SetRow)[] = weighted ? ["weight", "reps", "sets"] : ["reps", "sets"];
  const titles: Record<keyof SetRow, string> = { weight: "Weight", reps: "Reps", sets: "Sets" };

  const update = (i: number, field: keyof SetRow, raw: string) =>
    onChange(rows.map((r, j) => (j === i ? { ...r, [field]: raw === "" ? "" : Number(raw) } : r)));

  return (
    <div>
      <h3 className="font-semibold mb-1">{label}</h3>
      {rows.length > 0 && (
        <div className="flex gap-2 mb-1 text-xs text-gray-400">
          {fields.map((f) => (
            <div key={f} className="w-full">
              {titles[f]}
            </div>
          ))}
          <div className="w-6 shrink-0" />
        </div>
      )}
      {rows.map((set, i) => (
        <div key={i} className="flex gap-2 mb-2 items-center">
          {fields.map((f) => (
            <input
              key={f}
              type="number"
              inputMode="decimal"
              min={f === "sets" ? 1 : 0}
              step={f === "weight" ? "any" : 1}
              value={set[f]}
              onChange={(e) => update(i, f, e.target.value)}
              aria-label={`${def.name} ${label.toLowerCase()} ${i + 1} ${titles[f].toLowerCase()}`}
              className={input}
            />
          ))}
          <button
            type="button"
            onClick={() => onChange(rows.filter((_, j) => j !== i))}
            aria-label={`Remove ${def.name} ${label.toLowerCase()} ${i + 1}`}
            className="w-6 shrink-0 text-gray-400 hover:text-red-400"
          >
            ×
          </button>
        </div>
      ))}
      <button type="button" onClick={() => onChange([...rows, blankRow(rows[rows.length - 1])])} className="text-sm text-blue-400 hover:underline">
        + Add {label.toLowerCase()}
      </button>
    </div>
  );
}

// One lift in the entry form. A lift starts collapsed (not part of the
// session) showing what was done last time; "Log" opens it with those sets
// filled in.
export default function LiftCard({
  def,
  form,
  last,
  onChange,
}: {
  def: LiftDef;
  form: LiftForm;
  last: { date: string; section: LiftSection } | null;
  onChange: (form: LiftForm) => void;
}) {
  const setGroup = (group: Group) => (rows: SetRow[]) => onChange({ ...form, [group]: rows });

  return (
    <div className="p-4 border rounded shadow bg-slate-800">
      <div className="flex items-center justify-between gap-2">
        <h2 className="text-xl font-semibold">{def.name}</h2>
        <button
          type="button"
          onClick={() => onChange({ ...form, included: !form.included })}
          aria-label={form.included ? `Skip ${def.name}` : `Log ${def.name}`}
          className={`px-3 py-1 rounded text-sm shrink-0 ${form.included ? "bg-slate-700 hover:bg-slate-600" : "bg-blue-600 hover:bg-blue-500 text-white"}`}
        >
          {form.included ? "Skip" : "Log"}
        </button>
      </div>
      <p className="text-xs text-gray-400 mt-1">
        {last ? `Last: ${describeWork(last.section, def.kind)} · ${format(new Date(last.date), "MMM d")}` : "Not logged yet"}
      </p>

      {form.included && (
        <div className="mt-3 space-y-4">
          {def.kind === "weighted" && <SetRows def={def} label="Warm-up set" rows={form.warmup} onChange={setGroup("warmup")} />}
          <SetRows def={def} label="Working set" rows={form.work} onChange={setGroup("work")} />
        </div>
      )}
    </div>
  );
}
