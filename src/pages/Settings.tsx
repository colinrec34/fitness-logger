import { useState } from "react";
import { useLocation } from "react-router-dom";
import { downloadExport } from "../api/client";
import { errorMessage, toast } from "../lib/toast";
import ManageActivities from "../components/ManageActivities";
import WeeklyScheduleEditor from "../components/WeeklyScheduleEditor";

export default function Settings() {
  // Bumped when activities change, so the schedule editor re-reads which
  // workouts can be planned.
  const [activitiesVersion, setActivitiesVersion] = useState(0);
  const [exporting, setExporting] = useState(false);

  // Links like /settings#schedule (from the Home "This Week" card) jump to
  // the schedule section. The router doesn't scroll to hashes on its own, and
  // the page is too short to scroll until the editor has loaded, so this runs
  // from the editor's onLoaded callback.
  const { hash } = useLocation();
  function scrollToHash() {
    if (!hash) return;
    document.getElementById(hash.slice(1))?.scrollIntoView({ behavior: "smooth", block: "start" });
  }

  return (
    <div className="px-4 sm:px-6 lg:px-8 max-w-screen-md mx-auto">
      <h1 className="text-2xl font-bold mb-2 text-white">⚙️ Settings</h1>
      <p className="text-gray-400 mb-6">
        Your activities, in the order of the navbar links and the profile panels on the dashboard. Dashboard activity
        cards always show the most recently logged activity first. Hiding an activity keeps its logs. Changes save as
        you make them.
      </p>

      <ManageActivities onChanged={() => setActivitiesVersion((v) => v + 1)} />

      <h2 id="schedule" className="text-xl font-bold mt-12 mb-2 text-white scroll-mt-24">🗓️ Weekly Schedule</h2>
      <p className="text-gray-400 mb-6">
        Plan which days you work out. Anything you log for an activity that counts as a workout counts automatically.
        Changes apply from today onward, so past days are still judged against the plan you had then.
      </p>
      <WeeklyScheduleEditor onLoaded={scrollToHash} activitiesVersion={activitiesVersion} />

      <h2 className="text-xl font-bold mt-12 mb-2 text-white">💾 Your Data</h2>
      <p className="text-gray-400 mb-4">
        Download everything you've logged (activities, locations, logs and schedules) as a single JSON file.
      </p>
      <button
        type="button"
        disabled={exporting}
        onClick={async () => {
          setExporting(true);
          try {
            await downloadExport();
          } catch (err) {
            toast.error(errorMessage(err, "Couldn't export your data."));
          } finally {
            setExporting(false);
          }
        }}
        className="bg-slate-700 hover:bg-slate-600 px-4 py-2 rounded disabled:opacity-40 mb-16"
      >
        {exporting ? "Preparing..." : "Download my data"}
      </button>
    </div>
  );
}
