import { useEffect, useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";

import { addActivity, countsAsWorkout, listActivityTypes, reorderActivities, updateActivity } from "../api/client";
import type { Activity } from "../api/client";
import { keys } from "../api/hooks";
import { useAuth } from "../context/AuthContext";
import { errorMessage, toast } from "../lib/toast";

const MAX_NAME = 40; // matches MAX_DISPLAY_NAME on the server

function sortByPlacement(activities: Activity[]): Activity[] {
  return [...activities].sort((a, b) => a.placement_row - b.placement_row || a.placement_col - b.placement_col);
}

const smallButton = "bg-slate-700 px-3 py-1 rounded disabled:opacity-30 hover:bg-slate-600";

// The Settings list of the user's activities: reorder, rename, show/hide,
// choose whether each counts toward the weekly schedule, and add more from
// the known types. Every change saves immediately. onChanged fires after any
// change that affects which activities are schedulable.
export default function ManageActivities({ onChanged }: { onChanged?: () => void }) {
  const { activities, refreshActivities } = useAuth();
  const queryClient = useQueryClient();
  const typesQuery = useQuery({ queryKey: ["activity-types"], queryFn: listActivityTypes, staleTime: Infinity });

  const [busy, setBusy] = useState(false);
  const [renaming, setRenaming] = useState<string | null>(null); // activity id
  const [draftName, setDraftName] = useState("");
  // Shown order; follows the server's except while a move is being saved.
  const [order, setOrder] = useState<Activity[]>([]);
  useEffect(() => setOrder(sortByPlacement(activities)), [activities]);

  // Runs one change, then reloads the list the navbar, routes and cards use.
  async function apply(change: () => Promise<unknown>, failure: string, affectsSchedule = false) {
    setBusy(true);
    try {
      await change();
      await refreshActivities();
      if (affectsSchedule) {
        await queryClient.invalidateQueries({ queryKey: keys.adherence });
        onChanged?.();
      }
      return true;
    } catch (err) {
      toast.error(errorMessage(err, failure));
      setOrder(sortByPlacement(activities));
      return false;
    } finally {
      setBusy(false);
    }
  }

  function move(index: number, delta: number) {
    const target = index + delta;
    if (target < 0 || target >= order.length) return;
    const next = [...order];
    [next[index], next[target]] = [next[target], next[index]];
    setOrder(next);
    apply(() => reorderActivities(next.map((a) => a.slug)), "Couldn't save the new order.");
  }

  async function saveName(activity: Activity) {
    const name = draftName.trim();
    if (!name) {
      toast.error("Give the activity a name.");
      return;
    }
    if (name === activity.display_name || (await apply(() => updateActivity(activity.id, { display_name: name }), "Couldn't rename the activity.", true))) {
      setRenaming(null);
    }
  }

  const owned = new Set(activities.map((a) => a.slug));
  const addable = (typesQuery.data ?? []).filter((t) => !owned.has(t.slug));

  return (
    <div>
      {order.length === 0 ? (
        <p className="text-gray-400 italic">You have no activities yet. Add one below.</p>
      ) : (
        <ul className="bg-slate-800 rounded-xl shadow-md divide-y divide-slate-700">
          {order.map((activity, i) => (
            <li key={activity.id} className="px-4 py-3 space-y-2">
              <div className="flex items-center justify-between gap-3">
                {renaming === activity.id ? (
                  <form
                    className="flex items-center gap-2 min-w-0 flex-1"
                    onSubmit={(e) => {
                      e.preventDefault();
                      saveName(activity);
                    }}
                  >
                    <input
                      autoFocus
                      value={draftName}
                      maxLength={MAX_NAME}
                      onChange={(e) => setDraftName(e.target.value)}
                      aria-label={`New name for ${activity.display_name}`}
                      className="min-w-0 flex-1 bg-slate-900 border border-slate-600 rounded px-2 py-1"
                    />
                    <button type="submit" disabled={busy} className="bg-blue-500 px-3 py-1 rounded text-white disabled:opacity-40 hover:bg-blue-400">
                      Save
                    </button>
                    <button type="button" onClick={() => setRenaming(null)} className={smallButton}>
                      Cancel
                    </button>
                  </form>
                ) : (
                  <span className={`min-w-0 truncate ${activity.is_active ? "" : "text-gray-500"}`}>
                    {activity.display_name}
                    {!activity.is_active && " (hidden)"}
                  </span>
                )}
                <div className="flex gap-2 shrink-0">
                  <button type="button" onClick={() => move(i, -1)} disabled={busy || i === 0} className={smallButton} aria-label={`Move ${activity.display_name} up`}>
                    ↑
                  </button>
                  <button
                    type="button"
                    onClick={() => move(i, 1)}
                    disabled={busy || i === order.length - 1}
                    className={smallButton}
                    aria-label={`Move ${activity.display_name} down`}
                  >
                    ↓
                  </button>
                </div>
              </div>

              <div className="flex flex-wrap items-center gap-x-5 gap-y-2 text-sm text-gray-300">
                <label className="flex items-center gap-2">
                  <input
                    type="checkbox"
                    checked={activity.is_active}
                    disabled={busy}
                    onChange={(e) => {
                      const is_active = e.target.checked;
                      apply(() => updateActivity(activity.id, { is_active }), "Couldn't update the activity.", true);
                    }}
                  />
                  Show in navbar and dashboard
                </label>
                <label className="flex items-center gap-2">
                  <input
                    type="checkbox"
                    checked={countsAsWorkout(activity)}
                    disabled={busy}
                    onChange={(e) => {
                      const counts_as_workout = e.target.checked;
                      apply(() => updateActivity(activity.id, { settings: { counts_as_workout } }), "Couldn't update the activity.", true);
                    }}
                  />
                  Counts as a workout
                </label>
                {renaming !== activity.id && (
                  <button
                    type="button"
                    className="text-blue-400 hover:underline"
                    onClick={() => {
                      setDraftName(activity.display_name);
                      setRenaming(activity.id);
                    }}
                  >
                    Rename
                  </button>
                )}
              </div>
            </li>
          ))}
        </ul>
      )}

      <h3 className="text-lg font-semibold mt-6 mb-2 text-white">Add an activity</h3>
      {typesQuery.isError ? (
        <p className="text-red-400 italic">Couldn't load the list of activities you can add.</p>
      ) : typesQuery.isPending ? (
        <p className="text-gray-400 italic">Loading...</p>
      ) : addable.length === 0 ? (
        <p className="text-gray-400 italic">You've added every activity there is.</p>
      ) : (
        <>
          <div className="flex flex-wrap gap-2">
            {addable.map((type) => (
              <button
                key={type.slug}
                type="button"
                disabled={busy}
                onClick={async () => {
                  if (await apply(() => addActivity(type.slug), `Couldn't add ${type.display_name}.`, true)) {
                    toast.success(`${type.display_name} added.`);
                  }
                }}
                className="px-3 py-1 rounded-full text-sm border bg-slate-700 border-slate-600 text-gray-200 hover:bg-slate-600 disabled:opacity-40"
              >
                + {type.display_name}
                {type.imported && " *"}
              </button>
            ))}
          </div>
          {addable.some((t) => t.imported) && (
            <p className="text-xs text-gray-400 mt-2">
              * Has no entry form: these are filled in by the Strava sync, which is set up for one account on the server.
            </p>
          )}
        </>
      )}
    </div>
  );
}
