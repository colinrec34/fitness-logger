import { act, renderHook, waitFor } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { useState } from "react";
import { installFakeApi } from "../test/fakeApi";
import type { FakeLog } from "../test/fakeApi";
import { toDatetimeLocal } from "./datetimeLocal";
import { useLogEditor } from "./useLogEditor";

const at = (h: number, m: number, dayOffset = 0) => {
  const d = new Date(2026, 5, 10 + dayOffset, h, m, 17);
  return d.toISOString();
};
const existing: FakeLog = {
  id: "log-a",
  user_id: "u1",
  activity_id: "act",
  datetime: at(18, 30),
  location_id: "loc-1",
  data: { games: 3 },
};

function setup(initialDatetime: string) {
  const onLoad = vi.fn();
  const onReset = vi.fn();
  const hook = renderHook(() => {
    const [datetime, setDatetime] = useState(initialDatetime);
    const editor = useLogEditor<FakeLog>({ activityId: "act", datetime, setDatetime, onLoad, onReset });
    return { datetime, setDatetime, editor };
  });
  return { ...hook, onLoad, onReset };
}

describe("useLogEditor", () => {
  let api: ReturnType<typeof installFakeApi>;
  beforeEach(() => {
    api = installFakeApi({ logs: [existing] });
  });

  it("loads the day's existing log and adopts its exact time", async () => {
    const { result, onLoad } = setup("2026-06-10T09:00");
    await waitFor(() => expect(result.current.editor.editing?.id).toBe("log-a"));
    expect(result.current.datetime).toBe("2026-06-10T18:30");
    expect(onLoad).toHaveBeenCalledWith(expect.objectContaining({ id: "log-a" }));
  });

  it("saves an edit by id, leaving the stored time alone when it wasn't moved", async () => {
    const { result } = setup("2026-06-10T09:00");
    await waitFor(() => expect(result.current.editor.editing).not.toBeNull());
    await act(async () => {
      await result.current.editor.save({ datetime: result.current.datetime, location_id: "loc-1", data: { games: 5 } });
    });
    expect(api.writes()).toEqual([
      { method: "PATCH", path: "/logs/log-a", body: { location_id: "loc-1", data: { games: 5 } } },
    ]);
    expect(api.logs).toHaveLength(1);
    // Seconds on the stored instant survive (the form only has minutes).
    expect(api.logs[0].datetime).toBe(existing.datetime);
  });

  it("sends the new time when the user moves an edited log", async () => {
    const { result } = setup("2026-06-10T09:00");
    await waitFor(() => expect(result.current.editor.editing).not.toBeNull());
    await act(async () => {
      await result.current.editor.save({ datetime: "2026-06-10T07:15", location_id: null, data: {} });
    });
    expect(api.writes()[0].body).toMatchObject({ datetime: new Date(2026, 5, 10, 7, 15).toISOString() });
    expect(api.logs).toHaveLength(1);
  });

  it("doesn't reset a form the user is filling in on a day with no log", async () => {
    const { result, onReset, onLoad } = setup("2026-06-12T09:00");
    await waitFor(() => expect(api.calls.length).toBeGreaterThan(0));
    await act(async () => {});
    expect(result.current.editor.editing).toBeNull();
    expect(onLoad).not.toHaveBeenCalled();
    expect(onReset).not.toHaveBeenCalled();
  });

  it("clears the form when moving from a day with a log to one without", async () => {
    const { result, onReset } = setup("2026-06-10T09:00");
    await waitFor(() => expect(result.current.editor.editing).not.toBeNull());
    act(() => result.current.setDatetime("2026-06-12T09:00"));
    await waitFor(() => expect(result.current.editor.editing).toBeNull());
    expect(onReset).toHaveBeenCalledTimes(1);
  });

  it("startNew creates a second log on the same day instead of overwriting", async () => {
    const { result, onReset } = setup("2026-06-10T09:00");
    await waitFor(() => expect(result.current.editor.editing).not.toBeNull());
    act(() => result.current.editor.startNew());
    expect(result.current.editor.editing).toBeNull();
    expect(onReset).toHaveBeenCalled();
    await act(async () => {
      await result.current.editor.save({ datetime: "2026-06-10T20:00", location_id: null, data: { games: 1 } });
    });
    expect(api.writes()[0]).toMatchObject({ method: "POST", path: "/logs", body: { activity_id: "act" } });
    expect(api.logs).toHaveLength(2);
    // The new log is now the one being edited; a second save updates it.
    await act(async () => {
      await result.current.editor.save({ datetime: "2026-06-10T20:00", location_id: null, data: { games: 2 } });
    });
    expect(api.logs).toHaveLength(2);
  });

  it("startEdit loads a chosen log and its day lookup doesn't override it", async () => {
    const other: FakeLog = { ...existing, id: "log-b", datetime: at(21, 0), data: { games: 9 } };
    api.logs.push(other);
    const { result, onLoad } = setup("2026-06-12T09:00");
    act(() => result.current.editor.startEdit(other));
    expect(result.current.datetime).toBe(toDatetimeLocal(other.datetime));
    await act(async () => {});
    // The day's earliest log is log-a, but the user picked log-b.
    expect(result.current.editor.editing?.id).toBe("log-b");
    expect(onLoad).toHaveBeenLastCalledWith(expect.objectContaining({ id: "log-b" }));
  });

  it("remove deletes the log and clears the form if it was being edited", async () => {
    const { result, onReset } = setup("2026-06-10T09:00");
    await waitFor(() => expect(result.current.editor.editing).not.toBeNull());
    await act(async () => {
      await result.current.editor.remove(existing);
    });
    expect(api.logs).toHaveLength(0);
    expect(result.current.editor.editing).toBeNull();
    expect(onReset).toHaveBeenCalled();
  });

  it("rejects an invalid date instead of saving", async () => {
    const { result } = setup("2026-06-12T09:00");
    await expect(result.current.editor.save({ datetime: "", data: {} })).rejects.toThrow(/valid date/);
    expect(api.writes()).toHaveLength(0);
  });
});
