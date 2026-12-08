import { useState } from "react";
import { format, formatDistanceToNow } from "date-fns";
import {
  LineChart,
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

  const filteredLogs = filterLogsByRange(logs, range, (log) => log.datetime);

  const chartData = filteredLogs.map((log) => ({
    date: format(new Date(log.datetime), "MMMM d, yyyy"),
    weight: log.data.weight,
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
            margin={{ top: 10, right: 20, bottom: 5, left: -24 }}
          >
            <XAxis dataKey="date" fontSize={12} tickMargin={6} />
            <YAxis domain={["dataMin - 2", "dataMax + 2"]} fontSize={12} />
            <Tooltip
              content={({ active, payload, label }) =>
                active && payload && payload.length ? (
                  <div className="bg-slate-600 p-3 rounded text-sm text-white shadow">
                    <p className="font-semibold">Date: {label}</p>
                    <p>Weight: {payload[0].value} lbs</p>
                  </div>
                ) : null
              }
            />
            <Line
              type="monotone"
              dataKey="weight"
              stroke="#10b981"
              strokeWidth={2}
              dot={false}
            />
          </LineChart>
        </ResponsiveContainer>
      </div>
    </Card>
  );
}
