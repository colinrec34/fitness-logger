// The Strava-shaped `data` the Health Auto Export ingest writes for runs and
// hikes (server/src/lib/healthExport.js). Only the fields the UI reads.
export interface RouteLogData {
  name?: string;
  distance?: number; // meters
  moving_time?: number; // seconds
  elapsed_time?: number; // seconds
  total_elevation_gain?: number; // meters
  average_heartrate?: number; // bpm
  map?: { summary_polyline?: string };
}

export interface RouteConfig {
  slug: string;
  emoji: string;
  singular: string; // "Run"
  plural: string; // "Runs"
  mapTitle: string;
  // Whether pace is worth tracking (runs); hikes show distance and climb only.
  pace: boolean;
}

export const routeConfigs: Record<string, RouteConfig> = {
  running: { slug: "running", emoji: "🏃‍♂️", singular: "Run", plural: "Runs", mapTitle: "Run Start Locations", pace: true },
  hiking: { slug: "hiking", emoji: "🥾", singular: "Hike", plural: "Hikes", mapTitle: "Trail Locations", pace: false },
};
