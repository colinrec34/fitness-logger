import { useEffect, useState } from "react";

import { updateLocation } from "../../../api/client";
import { useInvalidateLocations, useLocations } from "../../../api/hooks";
import { useActivityId } from "../../../context/AuthContext";
import { errorMessage, toast } from "../../../lib/toast";
import SessionActivityPage, { useSessionForm } from "../session/SessionActivityPage";
import type { SessionExtension } from "../session/SessionActivityPage";
import { golfing as config, num } from "../session/config";

import { buildHoleScores, resizePars, resizeScores } from "./scorecard";
import type { CourseData, HoleScore } from "./types";

const inputClass = "w-full p-2 rounded bg-slate-700 text-white";

function NumberGrid({
  values,
  onChange,
  min,
  max,
}: {
  values: number[];
  onChange: (index: number, value: number) => void;
  min: number;
  max: number;
}) {
  return (
    <div className="grid grid-cols-6 gap-1">
      {values.map((v, i) => (
        <div key={i} className="flex flex-col items-center">
          <span className="text-[10px] text-gray-400">{i + 1}</span>
          <input
            type="number"
            min={min}
            max={max}
            className="w-full p-1 rounded bg-slate-700 text-white text-center text-sm"
            value={v}
            onChange={(e) => onChange(i, parseInt(e.target.value || "0") || 0)}
          />
        </div>
      ))}
    </div>
  );
}

// Holes + par-per-hole inputs, used for both adding and editing a course.
function CourseFields({
  holes,
  pars,
  onChange,
}: {
  holes: number;
  pars: number[];
  onChange: (holes: number, pars: number[]) => void;
}) {
  return (
    <>
      <div>
        <label className="block mb-1 text-sm">Holes</label>
        <input
          type="number"
          min={1}
          max={36}
          className={inputClass}
          value={holes}
          onChange={(e) => {
            const h = Math.min(parseInt(e.target.value || "0") || 0, 36);
            onChange(h, resizePars(pars, h));
          }}
        />
      </div>
      <div>
        <label className="block mb-1 text-sm">Par per hole</label>
        <NumberGrid values={pars} min={3} max={6} onChange={(i, v) => onChange(holes, pars.map((x, idx) => (idx === i ? v : x)))} />
      </div>
    </>
  );
}

// Golf is the shared session page plus two extras: courses carry holes/pars
// (stored in `locations.data`), and a round can be scored hole by hole.
// Live GPS round tracking is parked on the feature/golf-live-tracking branch.
export default function Golfing() {
  const activityId = useActivityId(config.slug);
  const form = useSessionForm(config);
  const { values, setValue, locationId } = form;
  const holes = num(values, "holes");

  const locations = useLocations<CourseData>(activityId).data ?? [];
  const invalidateLocations = useInvalidateLocations();
  const course = locations.find((l) => l.id === locationId);

  // Course being added.
  const [newCourse, setNewCourse] = useState({ holes: 18, pars: Array<number>(18).fill(4) });
  // Course info editor for the selected course.
  const [editCourse, setEditCourse] = useState<{ holes: number; pars: number[] } | null>(null);
  // Per-hole scorecard for the round in the form.
  const [showScorecard, setShowScorecard] = useState(false);
  const [pars, setPars] = useState<number[]>(Array(18).fill(4));
  const [strokes, setStrokes] = useState<number[]>(Array(18).fill(4));

  // Close the course editor when another course is picked.
  useEffect(() => setEditCourse(null), [locationId]);

  // Picking a course fills in its hole count if none is entered yet.
  const courseHoles = course?.data?.holes;
  useEffect(() => {
    if (courseHoles && !holes) setValue("holes", courseHoles);
    // Only when the course changes, not on every holes edit.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [locationId, courseHoles]);

  // Keep the scorecard the same length as "Holes", and the total score equal
  // to the scorecard's sum, while it is open.
  useEffect(() => {
    if (showScorecard) setPars((prev) => (prev.length === holes ? prev : resizePars(prev, holes)));
  }, [holes, showScorecard]);
  useEffect(() => {
    if (showScorecard) setStrokes((prev) => (prev.length === pars.length ? prev : resizeScores(prev, pars)));
  }, [pars, showScorecard]);
  const total = strokes.reduce((a, b) => a + b, 0);
  useEffect(() => {
    if (showScorecard) setValue("score", total);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [total, showScorecard]);

  function openScorecard() {
    const count = holes || course?.data?.holes || 18;
    const nextPars = course?.data?.pars?.length === count ? course.data.pars : resizePars(pars, count);
    if (!holes) setValue("holes", count);
    setPars(nextPars);
    setStrokes((prev) => resizeScores(prev, nextPars));
    setShowScorecard(true);
  }

  async function saveCourseInfo() {
    if (!course || !editCourse) return;
    try {
      await updateLocation<CourseData>(course.id, { data: editCourse });
      await invalidateLocations();
      if (!holes) setValue("holes", editCourse.holes);
      setEditCourse(null);
      toast.success("Course info saved.");
    } catch (err) {
      toast.error(errorMessage(err, "Couldn't save the course info."));
    }
  }

  const ext: SessionExtension = {
    newLocationExtra: (
      <CourseFields holes={newCourse.holes} pars={newCourse.pars} onChange={(h, p) => setNewCourse({ holes: h, pars: p })} />
    ),
    newLocationData: () => newCourse,
    onLocationAdded: () => {
      setValue("holes", newCourse.holes);
      setNewCourse({ holes: 18, pars: Array<number>(18).fill(4) });
    },

    locationPanel: course && (
      <div className="mt-2">
        <button
          type="button"
          className="text-blue-400"
          onClick={() =>
            setEditCourse(
              editCourse
                ? null
                : { holes: course.data?.holes ?? 18, pars: resizePars(course.data?.pars ?? [], course.data?.holes ?? 18) }
            )
          }
        >
          {editCourse ? "Cancel" : "Edit course info"}
        </button>
        {editCourse && (
          <div className="mt-2 space-y-2">
            <CourseFields holes={editCourse.holes} pars={editCourse.pars} onChange={(h, p) => setEditCourse({ holes: h, pars: p })} />
            <button type="button" onClick={saveCourseInfo} className="bg-blue-500 px-3 py-1 rounded text-white w-full">
              Save Course Info
            </button>
          </div>
        )}
      </div>
    ),

    renderField: (field) => {
      if (field.key !== "score") return undefined;
      const totalPar = pars.reduce((a, b) => a + b, 0);
      const diff = total - totalPar;
      return (
        <>
          <div className="flex items-center justify-between mb-1">
            <label className="block">Score</label>
            <button
              type="button"
              className="text-blue-400 text-sm"
              onClick={() => (showScorecard ? setShowScorecard(false) : openScorecard())}
            >
              {showScorecard ? "Hide scorecard" : "Enter scorecard by hole"}
            </button>
          </div>
          <input
            type="number"
            className={`${inputClass} disabled:opacity-60`}
            value={values.score}
            disabled={showScorecard}
            onChange={(e) => setValue("score", parseInt(e.target.value || "0") || 0)}
          />
          {showScorecard && (
            <div className="mt-2 space-y-2">
              <div>
                <label className="block mb-1 text-xs text-gray-400">Par per hole</label>
                <NumberGrid values={pars} min={3} max={6} onChange={(i, v) => setPars((prev) => prev.map((x, idx) => (idx === i ? v : x)))} />
              </div>
              <div>
                <label className="block mb-1 text-xs text-gray-400">Your score per hole</label>
                <NumberGrid values={strokes} min={1} max={15} onChange={(i, v) => setStrokes((prev) => prev.map((x, idx) => (idx === i ? v : x)))} />
              </div>
              <p className="text-xs text-gray-400">
                Total: {total} ({diff >= 0 ? "+" : ""}
                {diff} vs par)
              </p>
            </div>
          )}
        </>
      );
    },

    buildData: (data, editing) => {
      const scorecard = showScorecard && strokes.length === holes ? { pars, strokes } : null;
      const holeScores = buildHoleScores(scorecard, editing?.data?.holeScores as HoleScore[] | undefined);
      return holeScores ? { ...data, holeScores } : data;
    },

    onLoad: (log) => {
      const hs = log.data?.holeScores as HoleScore[] | undefined;
      if (hs?.length) {
        setPars(hs.map((h) => h.par ?? 4));
        setStrokes(hs.map((h) => h.strokes));
        setShowScorecard(true);
      } else {
        setShowScorecard(false);
      }
    },
    onReset: () => setShowScorecard(false),
  };

  return <SessionActivityPage config={config} form={form} ext={ext} />;
}
