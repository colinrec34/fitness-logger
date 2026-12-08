// Which component renders each activity slug: its page (routes) and its
// dashboard card (Home). Session and route activities are driven by config;
// only weight, lifting and golf have their own page components.
import type { FC } from "react";

import Weight from "./weight/Weight";
import WeightHomeCard from "./weight/WeightHomeCard";
import Lifting from "./lifting/Lifting";
import LiftingHomeCard from "./lifting/LiftingHomeCard";
import Golfing from "./golfing/Golfing";
import { SessionPage } from "./session/SessionActivityPage";
import SessionHomeCard from "./session/SessionHomeCard";
import { sessionConfigs } from "./session/config";
import RouteActivityPage from "./route/RouteActivityPage";
import RouteHomeCard from "./route/RouteHomeCard";
import { routeConfigs } from "./route/types";

export const activityPages: Record<string, FC> = { weight: Weight, lifting: Lifting };
export const activityCards: Record<string, FC> = { weight: WeightHomeCard, lifting: LiftingHomeCard };

// Each config gets its own component identity, so navigating between two
// session activities remounts the page with fresh form state.
for (const config of Object.values(sessionConfigs)) {
  activityPages[config.slug] = () => <SessionPage config={config} />;
  activityCards[config.slug] = () => <SessionHomeCard config={config} />;
}
activityPages.golfing = Golfing;

for (const config of Object.values(routeConfigs)) {
  activityPages[config.slug] = () => <RouteActivityPage config={config} />;
  activityCards[config.slug] = () => <RouteHomeCard config={config} />;
}

// Cards shown under "Your Progress" (in placement order) rather than in the
// newest-first "Latest Outdoor Activity" grid.
export const progressSlugs = new Set(["weight", "lifting"]);
