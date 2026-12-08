import { useState } from "react";
import { format, formatDistanceToNow } from "date-fns";
import {
  LineChart,
  Legend,
  Line,
  XAxis,
  YAxis,
  Tooltip,
  ResponsiveContainer,
} from "recharts";
import Card from "../../../components/Card";
import TimeRangeFilter, {
  filterLogsByRange,
  type TimeRange,
} from "../../../components/TimeRangeFilter";

import { useLogs } from "../../../api/hooks";
import { useActivityId } from "../../../context/AuthContext";
import { movingAverage } from "../../../lib/trends";
import type { WeightLogData } from "./types";

export default function WeightProgress() {
  const activityId = useActivityId("weight");
  const { data: logs = [], isPending: loading } = useLogs<WeightLogData>(activityId);
  const [range, setRange] = useState<TimeRange>("Max");

  // Loading State
  if (loading) {
    return (
      <Card title="⚖️ Body Weight">
        <p className="text-gray-400 italic">Loading...</p>
      </Card>
    );
  }

  // If no logs loaded
  if (logs.length === 0) {
    return (
      <Card title="⚖️ Body Weight">
        <p className="text-gray-400 italic">No data available.</p>
      </Card>
    );
  }

  // The trend is computed over the full history, then cut to the range, so
  // the start of a short range still averages the days before it.
  const trend = movingAverage(
    [...logs]
      .sort((a, b) => a.datetime.localeCompare(b.datetime))
      .map((log) => ({ time: Date.parse(log.datetime), value: log.data.weight, datetime: log.datetime })),
    7
  );
  const chartData = filterLogsByRange(trend, range, (p) => p.datetime).map((p) => ({
    date: format(new Date(p.datetime), "MMMM d, yyyy"),
    weight: p.value,
    average: p.average,
  }));

  const sortedLogs = [...logs].sort((a, b) =>
    b.datetime.localeCompare(a.datetime)
  );
  const latest = sortedLogs[0];
  const formattedDatetime = latest.datetime
    ? format(new Date(latest.datetime), "MMMM d, yyyy")
    : "";
  const relativeDate = latest?.datetime
    ? formatDistanceToNow(new Date(latest.datetime), { addSuffix: true })
    : "";

  return (
    <Card
      title={`⚖️ Body Weight: ${latest.data.weight} lbs`}
      subtitle={
        <span className="text-gray-400">
          {formattedDatetime} · {relativeDate}
        </span>
      }
    >
      <div className="mb-3">
        <TimeRangeFilter selected={range} onChange={setRange} />
      </div>
      <div className="w-full h-80">
        <ResponsiveContainer width="100%" height="100%">
          <LineChart
            data={chartData}
            margin={{ top: 10, right: 20, bottom: 5, left: 0 }}
          >
            <XAxis
              dataKey="date"
              fontSize={12}
              tickMargin={6}
              stroke="#94a3b8"
              minTickGap={40}
              tickFormatter={(d) => format(new Date(d), "MMM d")}
            />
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
                    <p className="font-semibold">Date: {label}</p>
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
    </Card>
  );
}
