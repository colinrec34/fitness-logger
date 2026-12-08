import { useEffect, useMemo, useRef, useState } from "react";
import {
  WEEKDAYS,
  browserTimezone,
  getSchedule,
  saveSchedule,
  timezoneOptions,
} from "../api/schedule";
import type { PlannedDay, WeekPlan, WorkoutActivity } from "../api/schedule";

// New plans start as "any workout, every day".
const DEFAULT_PLAN: WeekPlan = Object.fromEntries(WEEKDAYS.map((d) => [d.key, "any"]));

const chip = (selected: boolean) =>
  `px-3 py-1 rounded-full text-sm border transition-colors ${
    selected
      ? "bg-blue-500 border-blue-400 text-white"
      : "bg-slate-700 border-slate-600 text-gray-300 hover:bg-slate-600"
  }`;

// onLoaded fires once, after the loaded editor has rendered (Settings uses it
// to scroll to #schedule once the page is tall enough to scroll).
// Bump activitiesVersion when the activity list changes elsewhere on the page:
// the selectable workouts are re-fetched without touching unsaved plan edits.
export default function WeeklyScheduleEditor({
  onLoaded,
  activitiesVersion = 0,
}: {
  onLoaded?: () => void;
  activitiesVersion?: number;
}) {
  const onLoadedRef = useRef(onLoaded);
  onLoadedRef.current = onLoaded;
  const firedRef = useRef(false);

  const [activities, setActivities] = useState<WorkoutActivity[]>([]);
  const [plan, setPlan] = useState<WeekPlan>(DEFAULT_PLAN);
  const [timezone, setTimezone] = useState(browserTimezone());
  const [saved, setSaved] = useState<string | null>(null); // serialized last-saved state
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [status, setStatus] = useState<string | null>(null);

  useEffect(() => {
    getSchedule()
      .then(({ schedule, workout_activities }) => {
        setActivities(workout_activities);
        if (schedule) {
          setPlan(schedule.days);
          setTimezone(schedule.timezone);
          setSaved(JSON.stringify([schedule.timezone, schedule.days]));
        }
      })
      .catch((err) => setStatus(err instanceof Error ? err.message : "Failed to load schedule."))
      .finally(() => setLoading(false));
  }, []);

  useEffect(() => {
    if (activitiesVersion === 0) return;
    let stale = false;
    getSchedule()
      .then(({ workout_activities }) => {
        if (!stale) setActivities(workout_activities);
      })
      .catch(() => {});
    return () => {
      stale = true;
    };
  }, [activitiesVersion]);

  useEffect(() => {
    if (loading || firedRef.current) return;
    firedRef.current = true;
    onLoadedRef.current?.();
  }, [loading]);

  const zones = useMemo(() => timezoneOptions(timezone), [timezone]);
  const dirty = saved !== JSON.stringify([timezone, plan]);

  function setDay(key: string, value: PlannedDay) {
    setPlan((p) => ({ ...p, [key]: value }));
    setStatus(null);
  }

  function toggleActivity(key: string, slug: string) {
    const current = plan[key];
    const list = Array.isArray(current) ? current : [];
    const next = list.includes(slug) ? list.filter((s) => s !== slug) : [...list, slug];
    setDay(key, next.length ? next : "rest");
  }

  async function save() {
    setSaving(true);
    setStatus(null);
    try {
      const { schedule } = await saveSchedule(timezone, plan);
      setPlan(schedule.days);
      setSaved(JSON.stringify([schedule.timezone, schedule.days]));
      setStatus("Schedule saved.");
    } catch (err) {
      setStatus(err instanceof Error ? err.message : "Failed to save schedule.");
    } finally {
      setSaving(false);
    }
  }

  if (loading) return <p className="text-gray-400">Loading schedule…</p>;

  return (
    <div>
      <div className="bg-slate-800 rounded-xl shadow-md divide-y divide-slate-700">
        {WEEKDAYS.map((day) => {
          const value = plan[day.key] ?? "rest";
          const selected = Array.isArray(value) ? value : [];
          // Show active activities, plus any inactive one already in the plan.
          const choices = activities.filter((a) => a.is_active || selected.includes(a.slug));
          return (
            <div key={day.key} className="px-4 py-3 flex flex-col sm:flex-row sm:items-start gap-2">
              <span className="w-24 shrink-0 font-medium pt-1">{day.long}</span>
              <div className="flex flex-wrap gap-2">
                <button type="button" className={chip(value === "rest")} onClick={() => setDay(day.key, "rest")}>
                  💤 Rest
                </button>
                <button type="button" className={chip(value === "any")} onClick={() => setDay(day.key, "any")}>
                  ✨ Any workout
                </button>
                {choices.map((a) => (
                  <button
                    key={a.slug}
                    type="button"
                    className={chip(selected.includes(a.slug))}
                    onClick={() => toggleActivity(day.key, a.slug)}
                    aria-pressed={selected.includes(a.slug)}
                  >
                    {a.display_name}
                  </button>
                ))}
              </div>
            </div>
          );
        })}
      </div>

      <label className="mt-4 flex flex-col sm:flex-row sm:items-center gap-2 text-sm text-gray-300">
        <span>Timezone (decides which day a workout counts for)</span>
        <select
          value={timezone}
          onChange={(e) => {
            setTimezone(e.target.value);
            setStatus(null);
          }}
          className="bg-slate-700 text-white rounded px-2 py-1"
        >
          {zones.map((z) => (
            <option key={z} value={z}>
              {z}
            </option>
          ))}
        </select>
      </label>

      <div className="mt-4 flex items-center gap-4">
        <button
          type="button"
          onClick={save}
          disabled={saving || !dirty}
          className="bg-blue-500 px-4 py-2 rounded text-white disabled:opacity-40 hover:bg-blue-400"
        >
          {saving ? "Saving..." : saved ? "Save schedule" : "Create schedule"}
        </button>
        {status && <span className="text-sm text-gray-300">{status}</span>}
      </div>
    </div>
  );
}
