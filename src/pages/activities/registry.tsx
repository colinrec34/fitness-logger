// Which component renders each activity slug: its page (routes) and its
// dashboard card (Home). Session and route activities are driven by config;
// only weight, lifting and golf have their own page components.
//
// Everything is loaded lazily, so Leaflet and recharts are only downloaded by
// the pages that use them. Render these inside a <Suspense>.
import { lazy } from "react";
import type { FC } from "react";

import { sessionConfigs } from "./session/config";
import { routeConfigs } from "./route/types";

const SessionPage = lazy(() => import("./session/SessionActivityPage").then((m) => ({ default: m.SessionPage })));
const SessionHomeCard = lazy(() => import("./session/SessionHomeCard"));
const RouteActivityPage = lazy(() => import("./route/RouteActivityPage"));
const RouteHomeCard = lazy(() => import("./route/RouteHomeCard"));

export const activityPages: Record<string, FC> = {
  weight: lazy(() => import("./weight/Weight")),
  lifting: lazy(() => import("./lifting/Lifting")),
};
export const activityCards: Record<string, FC> = {
  weight: lazy(() => import("./weight/WeightHomeCard")),
  lifting: lazy(() => import("./lifting/LiftingHomeCard")),
};

// Each config gets its own component identity, so navigating between two
// session activities remounts the page with fresh form state.
for (const config of Object.values(sessionConfigs)) {
  activityPages[config.slug] = () => <SessionPage config={config} />;
  activityCards[config.slug] = () => <SessionHomeCard config={config} />;
}
activityPages.golfing = lazy(() => import("./golfing/Golfing"));

for (const config of Object.values(routeConfigs)) {
  activityPages[config.slug] = () => <RouteActivityPage config={config} />;
  activityCards[config.slug] = () => <RouteHomeCard config={config} />;
}

// Cards shown under "Your Progress" (in placement order) rather than in the
// newest-first "Latest Outdoor Activity" grid.
export const progressSlugs = new Set(["weight", "lifting"]);
