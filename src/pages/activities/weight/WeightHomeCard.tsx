import { format, formatDistanceToNow } from "date-fns";
import Card from "../../../components/Card";
import { useLogs } from "../../../api/hooks";
import { useActivityId } from "../../../context/AuthContext";
import { weightSummary, weightTrend } from "./stats";
import WeightChart from "./WeightChart";
import type { WeightLogData } from "./types";

// The weight chart as a card, for the Weight page.
export default function WeightProgress() {
  const activityId = useActivityId("weight");
  const { data: logs = [], isPending } = useLogs<WeightLogData>(activityId);
  const trend = weightTrend(logs.map((l) => ({ datetime: l.datetime, weight: l.data.weight })));
  const summary = weightSummary(trend);

  if (isPending || !summary) {
    return (
      <Card title="⚖️ Body Weight">
        <p className="text-gray-400 italic">{isPending ? "Loading..." : "No data available."}</p>
      </Card>
    );
  }
  const when = new Date(summary.currentDate);
  return (
    <Card
      title={`⚖️ Body Weight: ${summary.current} lbs`}
      subtitle={
        <span className="text-gray-400">
          {format(when, "MMMM d, yyyy")} · {formatDistanceToNow(when, { addSuffix: true })}
        </span>
      }
    >
      <WeightChart trend={trend} />
    </Card>
  );
}
