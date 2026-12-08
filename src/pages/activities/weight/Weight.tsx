import { useState } from "react";
import WeightProgress from "./WeightHomeCard";

import { saveLog } from "../../../api/client";
import { useInvalidateLogs } from "../../../api/hooks";
import { useActivityId } from "../../../context/AuthContext";
import { currentDatetimeLocal } from "../../../lib/datetimeLocal";
import { errorMessage, toast } from "../../../lib/toast";

export default function Weight() {
  const activityId = useActivityId("weight");
  const invalidateLogs = useInvalidateLogs();
  const [datetime, setDatetime] = useState(currentDatetimeLocal);
  const [weight, setWeight] = useState<number | "">("");
  const [saving, setSaving] = useState(false);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const when = new Date(datetime);
    if (weight === "" || isNaN(when.getTime())) {
      toast.error("Please enter a weight and a valid date.");
      return;
    }
    setSaving(true);
    try {
      await saveLog(activityId, { datetime: when.toISOString(), data: { weight } });
      // The chart below reads the same cached log list, so it updates too.
      await invalidateLogs();
      toast.success("Weight logged.");
    } catch (err) {
      toast.error(errorMessage(err, "Failed to save the weight."));
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="flex justify-center px-4 py-8">
      <div className="grid grid-cols-1 md:grid-cols-2 gap-8 max-w-5xl w-full">
        <div className="max-w-md w-full">
          <h1 className="text-3xl font-bold mb-6">Log Weight</h1>
          <form onSubmit={handleSubmit} className="space-y-4 mb-8">
            <div>
              <label className="block mb-1 font-medium">Date & Time</label>
              <input
                type="datetime-local"
                value={datetime}
                onChange={(e) => setDatetime(e.target.value)}
                className="w-full border px-3 py-2 rounded"
                required
              />
            </div>

            <div>
              <label className="block mb-1 font-medium">Weight (lbs)</label>
              <input
                type="number"
                value={weight}
                onChange={(e) => setWeight(e.target.value === "" ? "" : parseFloat(e.target.value))}
                className="w-full border px-3 py-2 rounded"
                step="0.1"
                required
              />
            </div>

            <button
              type="submit"
              disabled={saving}
              className="w-full bg-blue-600 hover:bg-blue-700 disabled:opacity-50 text-white font-semibold py-2 rounded"
            >
              {saving ? "Saving..." : "Save"}
            </button>
          </form>
        </div>

        <div className="w-full">
          <h2 className="text-xl font-semibold text-white mb-4">Weight Progress</h2>
          <WeightProgress />
        </div>
      </div>
    </div>
  );
}
