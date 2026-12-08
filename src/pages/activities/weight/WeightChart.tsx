import { useState } from "react";
import { format } from "date-fns";
import { Legend, Line, LineChart, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";

import TimeRangeFilter, { filterLogsByRange, type TimeRange } from "../../../components/TimeRangeFilter";
import type { TrendPoint } from "./stats";

// Weigh-ins and their 7-day average over a selectable range. The trend is
// computed over the full history before this cuts it to the range, so the
// start of a short range still averages the days before it.
export default function WeightChart({ trend, initialRange = "Max", heightClass = "h-80" }: { trend: TrendPoint[]; initialRange?: TimeRange; heightClass?: string }) {
  const [range, setRange] = useState<TimeRange>(initialRange);
  const data = filterLogsByRange(trend, range, (p) => p.datetime).map((p) => ({
    date: format(new Date(p.datetime), "MMMM d, yyyy"),
    weight: p.value,
    average: p.average,
  }));

  return (
    <>
      <div className="mb-3 overflow-x-auto scroll-hide">
        <TimeRangeFilter selected={range} onChange={setRange} />
      </div>
      {data.length === 0 ? (
        <p className={`${heightClass} text-gray-400 italic`}>No weigh-ins in this range.</p>
      ) : (
        <div className={`w-full ${heightClass}`}>
          <ResponsiveContainer width="100%" height="100%">
            <LineChart data={data} margin={{ top: 10, right: 20, bottom: 5, left: 0 }}>
              <XAxis dataKey="date" fontSize={12} tickMargin={6} stroke="#94a3b8" minTickGap={40} tickFormatter={(d) => format(new Date(d), "MMM d")} />
              <YAxis
                // Whole-pound bounds, so ticks are round numbers.
                domain={[(min: number) => Math.floor(min - 1), (max: number) => Math.ceil(max + 1)]}
                allowDecimals={false}
                width={44}
                fontSize={12}
                stroke="#94a3b8"
              />
              <Tooltip
                content={({ active, payload, label }) =>
                  active && payload && payload.length ? (
                    <div className="bg-slate-600 p-3 rounded text-sm text-white shadow">
                      <p className="font-semibold">{label}</p>
                      <p>Weight: {Math.round(payload[0].payload.weight * 10) / 10} lbs</p>
                      <p>7-day average: {payload[0].payload.average} lbs</p>
                    </div>
                  ) : null
                }
              />
              <Legend wrapperStyle={{ fontSize: 12 }} formatter={(value) => <span className="text-gray-200">{value}</span>} />
              <Line type="monotone" name="Each weigh-in" dataKey="weight" stroke="#64748b" strokeWidth={1} dot={false} />
              <Line type="monotone" name="7-day average" dataKey="average" stroke="#338ced" strokeWidth={2} dot={false} />
            </LineChart>
          </ResponsiveContainer>
        </div>
      )}
    </>
  );
}
