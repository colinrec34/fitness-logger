# CLAUDE.md

This file provides guidance to Claude Code (claude.ai/code) when working with code in this repository.

## Commands

```bash
npm run dev       # start dev server
npm run build     # tsc + vite build
npm run lint      # eslint
npm test          # vitest (jsdom): pure helpers, useLogEditor, page render tests
npm run preview   # preview production build
npm run test:e2e  # Playwright browser tests (needs `npm run build` first)
npm run screenshots  # full-page PNGs of every page into e2e/screenshots
```

Frontend tests live next to the code as `*.test.ts(x)`. `src/pages/activities/pages.test.tsx`
renders the real pages and cards against an in-memory API (`src/test/fakeApi.ts`) with only
Leaflet and the auth context stubbed.

Browser tests live in `e2e/` (Playwright, a desktop and a phone-sized Chromium). Don't call
`playwright test` directly: `e2e/run.mjs` starts a throwaway Postgres container (`fl-e2e-pg`,
port 55433; or uses `E2E_DATABASE_URL`, as CI does), applies migrations, serves the built
`dist/` from the Express server on port 3097, runs the specs and tears it all down. Specs make
their own account through the API (`e2e/helpers.ts`: `createUser`, `signIn`). Headless Chromium
needs `npx playwright install chromium` plus its system libraries.

`server/` has `dev`/`start`, `db:migrate` (create a migration in dev) and `db:deploy`, plus:
`npm run test:schedule` — unit checks for the schedule/streak logic (no DB).
`npm run test:smoke` — a dependency-free Node script
(`server/scripts/smoke-test.mjs`) that walks the real signup → auth →
activity → location → log path against a running server + real Postgres.

Schema changes are Prisma migrations (`server/prisma/migrations`, baseline `0_init`); after
editing `schema.prisma` run `npm run db:migrate` to generate one. The container entrypoint
(`server/scripts/start.sh`) runs `prisma migrate deploy`; a database that predates migrations
(built by `db push`) is baselined automatically by marking `0_init` applied.

### CI

`.github/workflows/ci.yml` runs on every push and PR: frontend build, lint and
tests, then `prisma migrate deploy`, a check that the migrations match
`schema.prisma`, and the backend smoke tests above against a Postgres
service container. It then runs the browser tests. This is a safety-net status check on
GitHub, not a deploy gate: `origin` has two push URLs (GitHub and the home
server's bare repo, `~/git/fitness-logger.git`), and the bare repo's
`post-receive` hook redeploys the instant `main` is pushed, whether or not CI
has finished. A clone without that second push URL only pushes to GitHub and
deploys nothing.

### On-course HTTPS access

`fitness.home` (the nginx vhost, `deploy/nginx-fitness.conf`) is plain HTTP
and LAN-only. Golf's live "Start a round" GPS shot tracking was taken out of
`main` by `d6bdde3`; commit `587ef9a` is the last state that has it (its old
branch was deleted). It needs the app
reachable off-LAN over a secure context, since browsers refuse
`navigator.geolocation` outside HTTPS. That access is still set up, and is
also how to reach the app away from home: it's served by `tailscale serve --bg --https=443 http://127.0.0.1:3002` on
the home server (tailnet-only, not exposed publicly — see `tailscale serve
status`), reachable at `https://colinrecker.tailaff13d.ts.net/` from any
device signed into the same tailnet. Tailscale manages the cert lifecycle
itself; there's nothing to renew manually and no nginx involvement. Requires
"HTTPS Certificates" enabled once for the tailnet (admin console → DNS) and
`sudo tailscale set --operator=colinrecker` run once on the server so
`tailscale serve` doesn't need `sudo` per-invocation.

## Architecture

**React 19 + TypeScript SPA** with a self-hosted **Express + Prisma + PostgreSQL** backend (JWT auth), served as one Docker container (Express serves the built SPA + `/api`). The frontend talks to the API through a typed client, `src/api/client.ts` (`listLogs`, `saveLog`, `updateLog`, `deleteLog`, locations, activities, `auth`), and reads through TanStack Query hooks in `src/api/hooks.ts` (`useLogs`, `useLatestLog`, `useLocations`, ...). After any log write call `useInvalidateLogs()`; every log query key starts with `"logs"`, so pages, dashboard cards, card ordering and the schedule card all refresh. The query cache is cleared when the signed-in user changes. All endpoints are scoped to the JWT user. No server-side rendering.

### Auth and activity registration

`AuthContext` (`src/context/AuthContext.tsx`) is the single source of truth for the authenticated user and their activity list. On login it fetches the `activities` table, which drives two things simultaneously:

1. **Navbar** — `Navbar.tsx` sorts and renders links from `activities` ordered by `placement_row`/`placement_col`; below `md` the links fold into a Menu dropdown
2. **Routes** — `App.tsx` dynamically registers a `<Route>` per active activity slug, mapping each slug to its component via `activityPages` in `src/pages/activities/registry.tsx`
3. **Home** — `Home.tsx` puts `ThisWeekCard` on top, then two columns. Left, "Activities": one card per active activity (via `activityCards` in the same registry) showing its latest log, re-sorted newest-first by `GET /api/logs/latest` (most recent log time per activity slug), never-logged activities last in placement order. Every card, Lifting included, is an `ActivityCard` (`src/components/ActivityCard.tsx`: title linking to the page, date, optional map, rows, notes). Weight has no card. Right, "Athletic Profile" (`src/components/profile/AthleticProfile.tsx`, a lazy chunk): body weight (latest, 7-day average, 30/90-day change from `weight/stats.ts`, `WeightChart`), past-year totals linking to `/trends`, then a panel per activity in placement order: lift bests with estimated 1RM and goal progress, run/hike totals and records (`route/records.ts`), and the first three `SessionConfig.stats` for session activities.

The `/settings` page (`src/pages/Settings.tsx`) manages activities through `ManageActivities` (`src/components/ManageActivities.tsx`); every change saves immediately and then refreshes `AuthContext`, so navbar, routes and cards update:

- **Add** — `POST /api/activities {slug}`. Only slugs in `server/src/lib/activityTypes.js` are accepted (the types the frontend registry has a page for; `GET /api/activities/types` lists them), the name defaults to the type's, and the activity is placed last. A duplicate is a 409.
- **Reorder** — `PUT /api/activities/order` with the full slug list, which renumbers placements to `row=index, col=0` in a transaction (shifting rows first to dodge the `(user_id, placement_row, placement_col)` unique constraint).
- **Rename / hide / counts as a workout** — `PATCH /api/activities/:id` (`display_name` 1–40 chars, `is_active`, `settings.counts_as_workout`). Hidden activities keep their logs and route; they just leave the navbar and dashboard. There is no delete.

Signup creates the starter activities (`STARTER_SLUGS`: weight, lifting), so a new account is not empty.

Pages and cards in the registry, plus Settings and Trends, are `React.lazy` chunks rendered inside `<Suspense>`, so Leaflet and recharts load only on pages that use them (`leafletIconFix` is imported by the map components, not the entry point).

This means adding a new activity type requires: an entry in the registry and in `server/src/lib/activityTypes.js` (users then add it from Settings). For a "session at a location" activity that is just a config object in `src/pages/activities/session/config.ts` (fields, history summary, stats, card rows); no new component. Components never hardcode an activity id: each user has their own rows, so pages and cards resolve theirs with `useActivityId(slug)` from `AuthContext`. `AuthContext` waits for the activity list before clearing `loading` (routes depend on it) and exposes `activitiesError` if it can't be loaded.

### Database tables

- `activities` — per-user config: `slug`, `display_name`, `is_active`, `placement_row`, `placement_col`
- `logs` — all activity entries: `user_id`, `activity_id`, `datetime`, `data` (JSONB), `location_id?`
- `locations` — named geo points: `user_id`, `activity_id`, `name`, `lat`, `lon`

- `schedules` — versioned weekly workout plan: `effective_from` (date), `timezone` (IANA), `days` (JSON, ISO weekday `"1"`–`"7"` → `"rest"` | `"any"` | `[slugs]`). One row per edit day; see "Weekly schedule" below.

`GET /api/logs?activity_id=` also takes `from`, `to` (ISO, inclusive), `order=asc|desc` and `limit`, so callers fetch only what they show (a dashboard card asks for `order=desc&limit=1`). `slim=1` drops each log's `data.map` (the GPS polyline); `useSlimLogs` uses it for totals and records. `POST /api/logs` upserts on `(activity_id, datetime)` (the exact instant). Editing goes through `PATCH /api/logs/:id` and `DELETE /api/logs/:id` instead: manual-entry pages use `useLogEditor` (`src/lib/useLogEditor.ts`), which loads the existing log when a day that has one is picked (adopting its time), so saving updates that log by id rather than writing a second one a few minutes apart. `EditingBanner` / `LogRowActions` (`src/components/LogEditControls.tsx`) are the shared edit/delete UI.

`GET /api/export` returns everything the caller owns (account email, activities, locations, logs, schedules) as one JSON download; Settings has the button.

`PATCH /api/activities/:id` merges `settings` into the existing object (send a key as `null` to drop it) rather than replacing it.

### Activity page patterns

**Route pages** (running, hiking): `route/RouteActivityPage.tsx` + `RouteHomeCard.tsx`, parameterised by `routeConfigs` in `route/types.ts`. Read-only: logs arrive via the Health Auto Export ingest (see below) with polyline-encoded routes, rendered with react-leaflet + `@mapbox/polyline`. Each run's map is wrapped in `LazyMount` so it is only created when scrolled near the viewport. Above the outings, `RouteInsights` shows records, a 12-week mileage chart with the weekly goal (`settings.weekly_goal_miles` on the activity, edited there) and, for runs (`RouteConfig.pace`), pace over the past year. The numbers are pure functions in `route/records.ts` (`routeRecords`, `weeklyMiles`, `paceSeries`, `weeklyGoal`). The ingest stores whole-activity totals only, so a "best pace, 5 km or longer" is the fastest whole-run average among runs of at least 5 km (1% GPS tolerance), not a split; keep it labelled that way.

**Session pages** (surfing, skiing, snorkeling, basketball, volleyball, tennis, golfing): one component, `session/SessionActivityPage.tsx`, plus `SessionHomeCard.tsx`, both driven by a `SessionConfig`. Two-column layout: form + session history on the left, `StatisticsSection` + a Leaflet map of saved locations on the right. Form state comes from `useSessionForm(config)`; `SessionPage` is the plain wrapper. Locations are stored in the `locations` table (the form holds the location id) and can be added inline via place search.

**Golf** (`golfing/Golfing.tsx`) is the session page plus a `SessionExtension`: courses store holes/pars in `locations.data`, and a round can be scored per hole (`golfing/scorecard.ts`), with the total score mirroring the scorecard. Use the same extension points (`renderField`, `locationPanel`, `newLocationExtra`, `buildData`, `onLoad`/`onReset`) for any other activity that needs more than fields.

**Weight** is a simple form plus a time-series chart.

**Lifting** (`lifting/`) has its own page. The lift list is per user: `lifting/lifts.ts` holds `DEFAULT_LIFTS` (squat, bench, deadlift, pull-ups, overhead press, power clean) and `liftsFromSettings`, which reads `settings.lifts` (`{key, name, kind: "weighted" | "bodyweight", goal?}`) on the lifting activity; `useLifts()` exposes it and `EditLifts` edits it. A log's `data` has one entry per lift *done that session*, under the lift's `key`: a weighted lift is `{warmup, work}` of `{reps, weight, sets}` rows, a bodyweight lift is a bare list of `{reps, sets}`; a skipped lift is absent. Custom lifts get `x_`-prefixed keys, and a key never changes once logs exist (the name can). Always read a lift through `liftSection(data, def)`: it handles older rows (zero-filled lifts that weren't done, `power` for clean, pull-ups stored one row per set).

In the form (`LiftCard`), each lift starts collapsed showing the last session's working sets; "Log" opens it prefilled with them, and rows can be added or removed. `Lifting.tsx` keeps only the lifts the user touched in state; the rest are derived (`formFor`) from the session being edited or the last session. Saving starts from the edited log's data so lifts no longer on the page keep theirs. `LiftCharts` shows per-lift history with records and an Epley estimated 1RM (`estimateOneRepMax`, sets of 12 reps or fewer).

Feedback to the user goes through `toast.success` / `toast.error` (`src/lib/toast.ts`, rendered by `<Toaster />` in `App.tsx`), not `alert()`. Deletes still use `window.confirm`.

### Phone use and the installable app

Below `lg` the dashboard shows one column at a time behind an Activities / Athletic Profile switch. Shortcuts for daily logging: "+ Log" on manual activities' cards (`ActivityCard`'s `logLabel`; imported runs and hikes have none), "Repeat last session" on session pages (place and numbers, not notes), and a "Weigh-in now" field in the profile's weight panel.

`vite-plugin-pwa` (`vite.config.ts`) emits `manifest.webmanifest` and a service worker that precaches the app shell only; `/api` is never cached, so there is no offline data or offline logging, and a new build takes over on the next load. Service workers need a secure context, so installing works from the tailnet HTTPS address, not plain-HTTP `fitness.home`. Icons are PNGs rendered from `public/icon.svg` by `node scripts/make-icons.mjs` (uses the Playwright Chromium); rerun it after changing the SVG.

### Trends

`/trends` (`src/pages/Trends.tsx`, linked in the navbar) shows the past year of workouts: a calendar heatmap, sessions per activity for the last 12 weeks or months, and weekly schedule adherence. It reads `GET /api/logs/timeline?from=ISO[&to=ISO]`, which returns `[{slug, datetime, meters?, seconds?}]` for every activity without log bodies (`useTimeline`; distance for runs/hikes, duration where the log has one), and `GET /api/schedule/adherence` for the past 52 weeks. The calculations are pure functions in `src/lib/trends.ts` (`heatmapWeeks`, `volumeBuckets`, `weeklyAdherence`, `movingAverage`); `volumeBuckets` takes a metric, behind the Sessions / Hours / Miles toggle, bucketed by the browser's local day with weeks starting Monday. Only activities that count as a workout (`countsAsWorkout` in `src/api/client.ts`, mirroring the server) are included. The weight chart draws a 7-day `movingAverage` over the weigh-ins. Chart colours on this page were validated for the slate-800 card surface: activities take the `SERIES` colours in Settings order, with any past the seventh folded into "Other".

### Shared utilities

- `StatisticsSection` (`src/components/StatisticsSection.tsx`) — generic stats card; takes a `computeStats` callback and wires it to `TimeRangeFilter`
- `TimeRangeFilter` / `filterLogsByRange` (`src/components/TimeRangeFilter.tsx`) — range buttons (1d/5d/1m/6m/YTD/1y/5y/Max) + filter function; used across all activity pages
- `groupLogsByLocation` / `FitBoundsPoints` (`src/lib/locationUtils.tsx`) — groups logs by their `location_id` for map marker tooltips; `FitBoundsPoints` auto-fits a Leaflet map to a set of points
- `currentDatetimeLocal` / `toDatetimeLocal` (`src/lib/datetimeLocal.ts`) — format now / any instant for `<input type="datetime-local">`
- `formatDuration` / `formatPace` / `metersToMiles` (`src/lib/format.ts`)
- `LazyMount` (`src/components/LazyMount.tsx`) — mounts children once scrolled near the viewport
- `metersToFeet` (`src/lib/units.ts`) — run/hike `total_elevation_gain` is stored in metres (as the ingest writes it) and converted at display

### Weekly schedule

`server/src/routes/schedule.js` (`/api/schedule`) + pure logic in `server/src/lib/schedule.js` (unit-tested by `server/scripts/schedule-test.mjs`, `npm run test:schedule`, run in CI).

- `GET /api/schedule` — current plan (or `null`) + schedulable `workout_activities`. `PUT /api/schedule {timezone, days}` — saves a version effective today (in that zone), replacing a same-day version.
- `GET /api/schedule/adherence?from&to` — per-day `{planned, done, status}` + `currentStreak`/`bestStreak`; defaults to the current Mon–Sun week, max 400 days. Statuses: `met`, `swapped` (did a different workout than planned), `bonus` (workout on a rest day), `rest`, `pending` (today, not yet), `missed`, `upcoming`, `unscheduled` (before the first plan). `met`/`swapped`/`bonus` extend the streak, `rest`/`pending` hold it, `missed` resets it.
- Completion is derived from existing `logs` — nothing extra is logged. Logs are bucketed into local days using the **latest** plan's timezone. Past days are scored against the version in force that day.
- `weight` never counts as a workout (the scale logs daily); override per activity with `settings.counts_as_workout` (true/false).
- UI: `WeeklyScheduleEditor` on `/settings`, `ThisWeekCard` at the top of Home; client in `src/api/schedule.ts`.

### ESF-551 scale webhook

`server/src/routes/esf551.js` — Express route (`POST /api/esf551`) that accepts weight readings from a Raspberry Pi Pico W running MicroPython (`pico/esf551/`), which reads an Etekcity ESF-551 smart scale over BLE. Writes a weight log via Prisma. Authenticated via a shared bearer token (`ESF551_WEBHOOK_TOKEN`).

### Health Auto Export workout ingest

`server/src/routes/healthExport.js` — Express route (`POST /api/health-export`) that accepts workout payloads from the Health Auto Export iOS app (REST API automation). The Strava app syncs workouts + GPS routes into Apple Health; HAE POSTs them here. Runs and hikes are converted (`server/src/lib/healthExport.js`) into the same Strava-shaped `data` JSON the running/hiking pages render (`map.summary_polyline`, `distance` in meters, `elapsed_time` in seconds) and upserted on `(activity_id, datetime=workout start)`; other workout types are skipped. Bearer-token auth (`HEALTH_EXPORT_TOKEN`). The route has its own 250mb JSON parser (GPS payloads are large), mounted in `app.js` ahead of the global 1mb parser; the nginx vhost (`deploy/nginx-fitness.conf`) raises `client_max_body_size` to match.

### Strava scraper (`strava-scraper/`)

Python container (docker-compose service `strava-scraper`) that replaces the paywalled Strava API: it authenticates to strava.com with a browser session cookie (`STRAVA_SESSION_COOKIE` = the `_strava4_session` cookie value from a logged-in browser — no password stored), lists activities via the training page's JSON endpoint (`/athlete/training_activities`), downloads GPX for new runs/hikes (`/activities/{id}/export_gpx`), computes distance/elevation from trackpoints, and POSTs each one to `/api/health-export` in HAE's workout format with an explicit `type` ("Run"/"Hike"; Strava titles are custom, so the ingest classifies on `type` before `name`). First run backfills full history; synced ids persist in the `strava_scraper_state` volume. Polls hourly (`STRAVA_SYNC_INTERVAL_SECONDS`). If it logs auth failures, the cookie expired — paste a fresh one into `.env` and restart the service.

### Environment variables (server)

| Variable | Used by |
|---|---|
| `DATABASE_URL` | Prisma / Postgres connection |
| `JWT_SECRET` / `JWT_EXPIRES_IN` | Token signing |
| `ESF551_WEBHOOK_TOKEN` | `routes/esf551.js` (bearer token) |
| `ESF551_USER_ID` | `routes/esf551.js` (target user) |
| `ESF551_WEIGHT_ACTIVITY_ID` | `api/esf551.ts` (optional, has default) |
| `HEALTH_EXPORT_TOKEN` | `routes/healthExport.js` (bearer token) |
| `HEALTH_EXPORT_USER_ID` | `routes/healthExport.js` (target user; falls back to `ESF551_USER_ID`) |
| `HEALTH_EXPORT_RUN_ACTIVITY_ID` / `HEALTH_EXPORT_HIKE_ACTIVITY_ID` | `routes/healthExport.js` (optional, default to the hardcoded page IDs) |
