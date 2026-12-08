import { CartesianGrid, Legend, Line, LineChart, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import { format } from "date-fns";
import { describeWork, liftHistory, liftRecords, unitFor } from "./lifts";
import type { LiftDef, LiftHistoryPoint } from "./lifts";
import type { LogRow } from "./types";

// Same validated series colours as the Trends page (slate-800 surface).
const COLORS = ["#338ced", "#e76624", "#00a888", "#d28e05", "#e24d8b", "#0aac23", "#9887ef"];

const shortDate = (iso: string) => format(new Date(iso), "MMM d, yyyy");

function Record({ label, value, unit, date }: { label: string; value: number; unit: string; date: string }) {
  return (
    <div className="bg-slate-900 rounded px-3 py-2">
      <div className="text-xs text-gray-400">{label}</div>
      <div className="font-semibold">
        {value} {unit}
      </div>
      <div className="text-xs text-gray-400">{shortDate(date)}</div>
    </div>
  );
}

function LiftChart({ def, history, color }: { def: LiftDef; history: LiftHistoryPoint[]; color: string }) {
  const weighted = def.kind === "weighted";
  const records = liftRecords(history);
  const valueName = weighted ? "Top working weight" : "Total reps";
  const secondaryName = weighted ? "Estimated 1RM" : "Best set";

  return (
    <div className="bg-slate-800 p-4 rounded-lg shadow-md">
      <h2 className="text-2xl font-semibold mb-2">{def.name}</h2>
      {history.length === 0 ? (
        <p className="italic text-gray-400">No data available</p>
      ) : (
        <>
          <div className="flex flex-wrap gap-2 mb-3">
            {records.best && <Record label={weighted ? "Heaviest" : "Most in a session"} value={records.best.value} unit={unitFor(def.kind)} date={records.best.date} />}
            {records.bestSecondary && (
              <Record
                label={weighted ? "Best estimated 1RM" : "Best single set"}
                value={records.bestSecondary.value}
                unit={unitFor(def.kind)}
                date={records.bestSecondary.date}
              />
            )}
            {def.goal && records.best && (
              <div className="bg-slate-900 rounded px-3 py-2">
                <div className="text-xs text-gray-400">Goal</div>
                <div className="font-semibold">
                  {def.goal} {unitFor(def.kind)}
                </div>
                <div className="text-xs text-gray-400">
                  {records.best.value >= def.goal ? "Reached" : `${def.goal - records.best.value} ${unitFor(def.kind)} to go`}
                </div>
              </div>
            )}
          </div>
          <ResponsiveContainer width="100%" height={250}>
            <LineChart data={history}>
              <CartesianGrid stroke="#334155" strokeDasharray="3 3" vertical={false} />
              <XAxis dataKey="date" tickFormatter={(iso) => format(new Date(iso), "M/d/yy")} stroke="#94a3b8" fontSize={12} />
              <YAxis stroke="#94a3b8" fontSize={12} domain={["auto", "auto"]} />
              <Tooltip
                content={({ active, payload }) => {
                  const point = active ? (payload?.[0]?.payload as LiftHistoryPoint | undefined) : undefined;
                  if (!point) return null;
                  return (
                    <div className="bg-slate-700 text-white p-2 rounded shadow-md text-sm">
                      <div className="font-semibold">{format(new Date(point.date), "EEE, MMM d, yyyy")}</div>
                      <div>{describeWork(point.section, def.kind)}</div>
                      {weighted && point.secondary !== null && <div className="text-gray-300">Est. 1RM {point.secondary} lbs</div>}
                    </div>
                  );
                }}
              />
              <Legend wrapperStyle={{ fontSize: 12 }} formatter={(value) => <span className="text-gray-200">{value}</span>} />
              <Line type="monotone" name={valueName} dataKey="value" stroke={color} strokeWidth={3} dot={{ r: 3 }} activeDot={{ r: 6 }} />
              <Line
                type="monotone"
                name={secondaryName}
                dataKey="secondary"
                stroke="#cbd5e1"
                strokeWidth={1.5}
                strokeDasharray="5 4"
                dot={false}
                connectNulls
              />
            </LineChart>
          </ResponsiveContainer>
        </>
      )}
    </div>
  );
}

// One chart per lift: the session's headline number over time, with the
// lift's records above it.
export default function LiftCharts({ lifts, logs }: { lifts: LiftDef[]; logs: LogRow[] }) {
  return (
    <div className="space-y-8">
      {lifts.map((def, i) => (
        <LiftChart key={def.key} def={def} history={liftHistory(logs, def)} color={COLORS[i % COLORS.length]} />
      ))}
    </div>
  );
}
