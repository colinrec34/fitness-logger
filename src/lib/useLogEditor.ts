import { useEffect, useRef, useState } from "react";
import { apiFetch, supabase } from "../api/supabaseClient";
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
  // Fill the form from an existing log / clear it for a new one.
  onLoad: (log: L) => void;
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
  const [editing, setEditing] = useState<L | null>(null);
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
    supabase
      .from("logs")
      .select("*")
      .eq("activity_id", activityId)
      .gte("datetime", start.toISOString())
      .lte("datetime", end.toISOString())
      .order("datetime", { ascending: true })
      .limit(1)
      .maybeSingle()
      .then(({ data, error }) => {
        if (cancelled) return;
        if (error) {
          console.error("Error fetching log for date:", error);
          return;
        }
        if (data) {
          setEditing(data as L);
          callbacks.current.setDatetime(toDatetimeLocal(data.datetime));
          callbacks.current.onLoad(data as L);
        } else {
          setEditing(null);
          callbacks.current.onReset();
        }
      });
    return () => {
      cancelled = true;
    };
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
      saved = await apiFetch(`/logs/${editing.id}`, {
        method: "PATCH",
        body: JSON.stringify(moved ? { ...rest, datetime: when.toISOString() } : rest),
      });
    } else {
      saved = await apiFetch("/logs", {
        method: "POST",
        body: JSON.stringify({ ...rest, activity_id: activityId, datetime: when.toISOString() }),
      });
    }
    skipDayRef.current = toDatetimeLocal(saved.datetime).slice(0, 10);
    setEditing(saved);
    return saved;
  }

  async function remove(log: L): Promise<void> {
    await apiFetch(`/logs/${log.id}`, { method: "DELETE" });
    if (editing?.id === log.id) {
      skipDayRef.current = day;
      setEditing(null);
      onReset();
    }
  }

  return { editing, startEdit, startNew, save, remove };
}
