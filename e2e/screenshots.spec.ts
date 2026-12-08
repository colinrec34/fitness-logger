// Not a test of behaviour: saves a full-page screenshot of every page for a
// seeded account, at each project's viewport, so the UI can be looked over
// before a deploy. Runs only via `npm run screenshots`.
import { test } from "@playwright/test";
import { createUser, daysAgo, seedRun, signIn } from "./helpers";

const dir = process.env.SCREENSHOT_DIR;

test.describe("screenshots", () => {
  test.skip(!dir, "set SCREENSHOT_DIR (npm run screenshots)");

  test("every page", async ({ page, request }, info) => {
    test.setTimeout(180_000);
    const session = await createUser(request);
    for (const slug of ["running", "hiking", "basketball", "golfing", "surfing"]) await session.addActivity(slug);

    const weight = await session.activityId("weight");
    for (let i = 0; i < 60; i++) {
      await session.api("POST", "/logs", { activity_id: weight, datetime: daysAgo(i, 7), data: { weight: 182 - i * 0.05 + Math.sin(i) * 1.2 } });
    }
    const lifting = await session.activityId("lifting");
    for (let i = 0; i < 12; i++) {
      const w = (base: number) => ({ warmup: [{ reps: 5, weight: 45, sets: 2 }], work: [{ reps: 5, weight: base + (12 - i) * 5, sets: 3 }] });
      await session.api("POST", "/logs", {
        activity_id: lifting,
        datetime: daysAgo(i * 4 + 1, 18),
        data: { squat: w(185), ...(i % 2 ? { bench: w(135) } : { overhead: w(85) }), pullups: [{ reps: 8, sets: 3 }], notes: i === 0 ? "Felt strong" : "" },
      });
    }
    for (let i = 0; i < 10; i++) await seedRun(session, "running", i * 5 + 2, 3 + (i % 4), 27 + (i % 4) * 9, i % 2 ? "Evening Run" : "Morning Run");
    await seedRun(session, "hiking", 6, 7.4, 215, "Bear Peak");
    const court = await session.activityId("basketball");
    const gym = await session.api("POST", "/locations", { activity_id: court, name: "Rec Center", lat: 39.74, lon: -104.99 });
    for (let i = 0; i < 5; i++) {
      await session.api("POST", "/logs", { activity_id: court, location_id: gym.id, datetime: daysAgo(i * 7 + 3, 19), data: { duration_min: 60, games: 3 + i, players: 8, notes: "" } });
    }
    await session.api("PUT", "/schedule", {
      timezone: Intl.DateTimeFormat().resolvedOptions().timeZone,
      days: { 1: ["lifting"], 2: ["running"], 3: "rest", 4: ["lifting"], 5: "any", 6: ["running"], 7: "rest" },
    });

    await signIn(page, session);
    for (const path of ["/", "/trends", "/settings", "/weight", "/lifting", "/running", "/hiking", "/basketball", "/golfing"]) {
      await page.goto(path);
      await page.waitForLoadState("networkidle");
      await page.waitForTimeout(800); // charts animate in
      const name = path === "/" ? "dashboard" : path.slice(1);
      await page.screenshot({ path: `${dir}/${info.project.name}-${name}.png`, fullPage: true });
    }
    // Phone-only views: the dashboard's profile side and the open menu.
    await page.goto("/");
    const profileTab = page.getByRole("button", { name: /Athletic Profile/ });
    if (await profileTab.isVisible()) {
      await profileTab.click();
      await page.waitForLoadState("networkidle");
      await page.waitForTimeout(800);
      await page.screenshot({ path: `${dir}/${info.project.name}-dashboard-profile.png`, fullPage: true });
      await page.getByRole("button", { name: "Menu", exact: true }).click();
      await page.screenshot({ path: `${dir}/${info.project.name}-menu.png` });
    }
  });
});
