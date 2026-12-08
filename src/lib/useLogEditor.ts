import { useEffect, useRef, useState } from "react";
import { deleteLog, listLogs, saveLog, updateLog } from "../api/client";
import { toDatetimeLocal } from "./datetimeLocal";

interface BaseLog {
  id: string;
  datetime: string;
}

interface SaveBody {
  // The form's datetime-local value.
  datetime: string;
  location_id?: string | null;
  data: unknown;
}

interface Options<L> {
  activityId: string;
  datetime: string;
  setDatetime: (value: string) => void;
  // Fill the form from an existing log.
  onLoad: (log: L) => void;
  // Clear a form that was showing an existing log (not called for a form the
  // user has only typed into).
  onReset: () => void;
}

/**
 * Tracks which log (if any) a manual-entry form is editing.
 *
 * Picking a day that already has a log loads it and adopts its exact time, so
 * saving updates that log by id instead of writing a second one a few minutes
 * apart. `startNew` opts out for the current day (a second session), and
 * `startEdit` loads a specific log from the history list.
 */
export function useLogEditor<L extends BaseLog>({ activityId, datetime, setDatetime, onLoad, onReset }: Options<L>) {
  const [editing, setEditingState] = useState<L | null>(null);
  const editingRef = useRef<L | null>(null);
  function setEditing(log: L | null) {
    editingRef.current = log;
    setEditingState(log);
  }
  // Day ("YYYY-MM-DD") whose automatic lookup is suppressed, because the user
  // picked a specific log on it or asked for a new entry.
  const skipDayRef = useRef<string | null>(null);
  const callbacks = useRef({ setDatetime, onLoad, onReset });
  callbacks.current = { setDatetime, onLoad, onReset };

  const day = datetime.slice(0, 10);

  useEffect(() => {
    if (!activityId || !/^\d{4}-\d{2}-\d{2}$/.test(day)) return;
    if (skipDayRef.current === day) return;
    skipDayRef.current = null;

    const start = new Date(`${day}T00:00:00`);
    const end = new Date(`${day}T23:59:59.999`);
    if (isNaN(start.getTime())) return;

    let cancelled = false;
    listLogs({ activityId, from: start, to: end, order: "asc", limit: 1 })
      .then(([found]) => {
        if (cancelled) return;
        if (found) {
          setEditing(found as unknown as L);
          callbacks.current.setDatetime(toDatetimeLocal(found.datetime));
          callbacks.current.onLoad(found as unknown as L);
        } else if (editingRef.current) {
          setEditing(null);
          callbacks.current.onReset();
        }
      })
      .catch((err) => {
        if (!cancelled) console.error("Error fetching log for date:", err);
      });
    return () => {
      cancelled = true;
    };
    // setEditing only touches a ref and a state setter.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [activityId, day]);

  function startEdit(log: L) {
    const local = toDatetimeLocal(log.datetime);
    skipDayRef.current = local.slice(0, 10);
    setEditing(log);
    setDatetime(local);
    onLoad(log);
    window.scrollTo({ top: 0, behavior: "smooth" });
  }

  function startNew() {
    skipDayRef.current = day;
    setEditing(null);
    onReset();
  }

  // Updates the log being edited, or creates one. Throws on failure.
  async function save(body: SaveBody): Promise<L> {
    const when = new Date(body.datetime);
    if (isNaN(when.getTime())) throw new Error("Please pick a valid date and time.");
    const rest = { location_id: body.location_id ?? null, data: body.data };
    let saved: L;
    if (editing) {
      // Leave the stored instant alone unless the user actually moved it
      // (the form only has minute precision).
      const moved = toDatetimeLocal(editing.datetime) !== body.datetime;
      saved = (await updateLog(editing.id, moved ? { ...rest, datetime: when.toISOString() } : rest)) as unknown as L;
    } else {
      saved = (await saveLog(activityId, { ...rest, datetime: when.toISOString() })) as unknown as L;
    }
    skipDayRef.current = toDatetimeLocal(saved.datetime).slice(0, 10);
    setEditing(saved);
    return saved;
  }

  async function remove(log: L): Promise<void> {
    await deleteLog(log.id);
    if (editing?.id === log.id) {
      skipDayRef.current = day;
      setEditing(null);
      onReset();
    }
  }

  return { editing, startEdit, startNew, save, remove };
}
