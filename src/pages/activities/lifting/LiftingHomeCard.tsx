import Card from "../../../components/Card";
import { format, formatDistanceToNow } from "date-fns";
import { useLogs } from "../../../api/hooks";
import { useActivityId } from "../../../context/AuthContext";

import { describeWork, liftHistory, liftRecords, unitFor } from "./lifts";
import { useLifts } from "./useLifts";
import type { LiftingLogData } from "./types";

const TITLE = "🏋️‍♂️ Latest Lift";

// Sessions left at the usual 5 lb jump per session.
const sessionsToGoal = (current: number, goal: number) => Math.ceil((goal - current) / 5);

// Dashboard card: for each lift, the most recent session's working sets, the
// record, and progress toward the goal set under "Edit lifts".
export default function LiftProgress() {
  const activityId = useActivityId("lifting");
  const { lifts } = useLifts();
  const { data: logs = [], isPending, isError } = useLogs<LiftingLogData>(activityId);

  if (isPending || isError || logs.length === 0) {
    return (
      <Card title={TITLE}>
        <p className={`italic ${isError ? "text-red-400" : "text-gray-400"}`}>
          {isPending ? "Loading..." : isError ? "Couldn't load your lifting sessions." : "No logs recorded yet."}
        </p>
      </Card>
    );
  }

  const latest = logs.reduce((a, b) => (b.datetime > a.datetime ? b : a));
  const when = new Date(latest.datetime);

  return (
    <Card
      title={TITLE}
      subtitle={
        <span className="text-gray-400">
          {format(when, "MMMM d, yyyy")} · {formatDistanceToNow(when, { addSuffix: true })}
        </span>
      }
      footer={latest.data.notes && <p className="italic text-gray-400 whitespace-pre-line max-w-md">"{latest.data.notes}"</p>}
    >
      <div className="grid grid-cols-1 md:grid-cols-2 gap-x-6 gap-y-4">
        {lifts.map((def) => {
          const history = liftHistory(logs, def);
          const last = history[history.length - 1];
          const best = liftRecords(history).best;
          const unit = unitFor(def.kind);
          return (
            <div key={def.key}>
              <p className="font-semibold">
                {def.name}: <span className="ml-1 font-bold">{last ? `${last.value} ${unit}` : "—"}</span>
              </p>
              {last && (
                <p className="text-sm text-gray-300">
                  {describeWork(last.section, def.kind)}
                  {last.date !== latest.datetime && ` · ${format(new Date(last.date), "MMM d")}`}
                </p>
              )}
              {best && (
                <p className="text-sm text-gray-400">
                  Best {best.value} {unit}
                  {def.goal &&
                    (best.value >= def.goal
                      ? ` · goal ${def.goal} reached`
                      : def.kind === "weighted" && last
                        ? ` · goal ${def.goal} → ${sessionsToGoal(last.value, def.goal)} sessions`
                        : ` · goal ${def.goal}`)}
                </p>
              )}
            </div>
          );
        })}
      </div>
    </Card>
  );
}
