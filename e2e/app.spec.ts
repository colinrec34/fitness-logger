import { expect, test } from "@playwright/test";
import { createUser, daysAgo, field, seedRun, signIn, withNav } from "./helpers";

test("sign up through the form lands on a dashboard with the starter activities", async ({ page }) => {
  const email = `e2e-ui-${Date.now()}-${test.info().project.name}@example.com`;
  await page.goto("/");
  await expect(page).toHaveURL(/\/login$/);
  await page.getByRole("button", { name: /sign up/i }).last().click();
  await page.locator('input[type="email"]').fill(email);
  await page.locator('input[type="password"]').fill("e2e-password");
  await page.locator('button[type="submit"]').click();

  await expect(page.getByRole("heading", { name: /This Week/ })).toBeVisible();
  await withNav(page, async (nav) => {
    await expect(nav.getByRole("link", { name: "Weight" })).toBeVisible();
    await expect(nav.getByRole("link", { name: "Lifting" })).toBeVisible();
    await expect(nav.getByRole("link", { name: "Trends" })).toBeVisible();
  });
});

test("add, rename and hide an activity in Settings", async ({ page, request }) => {
  await signIn(page, await createUser(request));
  await page.goto("/settings");

  await page.getByRole("button", { name: "+ Tennis" }).click();
  await withNav(page, (nav) => expect(nav.getByRole("link", { name: "Tennis" })).toBeVisible());
  await expect(page.getByRole("button", { name: "+ Tennis" })).toHaveCount(0);

  const row = page.getByRole("listitem").filter({ hasText: "Tennis" });
  await row.getByRole("button", { name: "Rename" }).click();
  await page.getByLabel("New name for Tennis").fill("Pickleball");
  await page.getByRole("button", { name: "Save", exact: true }).click();
  await withNav(page, (nav) => expect(nav.getByRole("link", { name: "Pickleball" })).toBeVisible());

  await page.getByRole("listitem").filter({ hasText: "Pickleball" }).getByLabel("Show in navbar and dashboard").click(); // saves, then re-renders unchecked
  await withNav(page, (nav) => expect(nav.getByRole("link", { name: "Pickleball" })).toHaveCount(0));
  await expect(page.getByText("Pickleball (hidden)")).toBeVisible();
});

test("log, edit and delete a session", async ({ page, request }) => {
  const session = await createUser(request);
  const basketball = await session.addActivity("basketball");
  await session.api("POST", "/locations", { activity_id: basketball, name: "Rec Center", lat: 39.74, lon: -104.99 });
  await signIn(page, session);
  await page.goto("/basketball");

  await expect(page.getByText("No sessions logged yet.")).toBeVisible();
  await field(page, "Location").selectOption({ label: "Rec Center" });
  await field(page, "Games").fill("3");
  await field(page, "Players").fill("8");
  await page.getByRole("button", { name: "Save Session" }).click();

  const history = page.getByRole("listitem").filter({ hasText: "60 min · 3 games · 8 players" });
  await expect(history).toBeVisible();
  await expect(history).toContainText("Rec Center");

  // Today's session is now loaded for editing; saving updates it in place.
  await expect(page.getByText(/Editing the entry from/)).toBeVisible();
  await field(page, "Games").fill("5");
  await page.getByRole("button", { name: "Update Session" }).click();
  await expect(page.getByRole("listitem").filter({ hasText: "60 min · 5 games · 8 players" })).toBeVisible();
  await expect(page.getByRole("listitem").filter({ hasText: /\d+ min · \d+ games/ })).toHaveCount(1);

  page.once("dialog", (dialog) => dialog.accept());
  await page.getByRole("listitem").filter({ hasText: "60 min · 5 games" }).getByRole("button", { name: "Delete" }).click();
  await expect(page.getByText("No sessions logged yet.")).toBeVisible();
});

test("lifting opens a lift prefilled from the last session and saves only that lift", async ({ page, request }) => {
  const session = await createUser(request);
  await session.api("POST", "/logs", {
    activity_id: await session.activityId("lifting"),
    datetime: daysAgo(3),
    data: { squat: { warmup: [{ reps: 5, weight: 45, sets: 2 }], work: [{ reps: 5, weight: 225, sets: 3 }] }, notes: "" },
  });
  await signIn(page, session);
  await page.goto("/lifting");

  await expect(page.getByText(/^Last: 225 × 5 × 3/)).toBeVisible();
  await page.getByRole("button", { name: "Log Back Squat" }).click();
  const weight = page.getByLabel("Back Squat working set 1 weight");
  await expect(weight).toHaveValue("225");
  await weight.fill("230");
  await page.getByRole("button", { name: "Save Session" }).click();

  await expect(page.getByText(/New record: Back Squat 230 lbs/)).toBeVisible();
  await expect(page.getByRole("listitem").filter({ hasText: "Back Squat: 230 lbs" })).toBeVisible();
  // The chart's record tile reflects it.
  await expect(page.getByText("Heaviest").locator("..")).toContainText("230 lbs");
});

test("runs show their numbers and Trends counts them", async ({ page, request }) => {
  const session = await createUser(request);
  await session.addActivity("running");
  await seedRun(session, "running", 2, 5, 42.5, "Morning Run");
  await seedRun(session, "running", 9, 3.1, 27, "Easy Run");
  await signIn(page, session);

  await page.goto("/running");
  await expect(page.getByRole("heading", { name: /Morning Run/ })).toBeVisible();
  await expect(page.getByText("5.00 mi · 279 ft · 42m 30s · 8:30 / mi")).toBeVisible();

  // Records, and a weekly goal that sticks.
  const records = page.getByRole("region", { name: "Records" });
  await expect(records.getByRole("listitem").filter({ hasText: "Longest run" })).toContainText("5.00 mi");
  await expect(records.getByRole("listitem").filter({ hasText: "Best pace, 5 km or longer" })).toContainText("8:30 / mi");
  const weekly = page.getByRole("region", { name: "Weekly mileage" });
  await weekly.getByRole("button", { name: "Set a weekly goal" }).click();
  await weekly.getByLabel("Weekly goal (miles)").fill("12");
  await weekly.getByRole("button", { name: "Save" }).click();
  await expect(weekly.getByRole("progressbar")).toBeVisible();
  await page.reload();
  await expect(page.getByRole("region", { name: "Weekly mileage" })).toContainText("of 12 mi");

  await page.goto("/trends");
  await expect(page.getByRole("heading", { name: "Workout calendar" })).toBeVisible();
  await expect(page.getByText("Workouts", { exact: true }).locator("..")).toContainText("2");
  await expect(page.getByRole("img", { name: /: Running$/ })).toHaveCount(2);
  await page.getByRole("button", { name: "Miles", exact: true }).click();
  await expect(page.getByRole("heading", { name: "Miles per week" })).toBeVisible();
});

test("reloading an activity page or Trends keeps you there", async ({ page, request }) => {
  await signIn(page, await createUser(request));
  for (const path of ["/lifting", "/trends", "/settings"]) {
    await page.goto(path);
    await page.reload();
    await expect(page.getByText("404")).toHaveCount(0);
    await expect(page).toHaveURL(new RegExp(`${path}$`));
    await expect(page.getByRole("heading").first()).toBeVisible();
  }
});

test("dashboard shortcuts: quick weigh-in, Log on a card, repeat last session", async ({ page, request }) => {
  const session = await createUser(request);
  const basketball = { id: await session.addActivity("basketball") };
  const court = await session.api("POST", "/locations", { activity_id: basketball.id, name: "Rec Center", lat: 39.74, lon: -104.99 });
  await session.api("POST", "/logs", { activity_id: basketball.id, location_id: court.id, datetime: daysAgo(3, 18), data: { duration_min: 75, games: 4, players: 10 } });
  await signIn(page, session);
  await page.goto("/");

  // On a phone the profile is behind a switch; on a wide screen it's already there.
  const profileTab = page.getByRole("button", { name: /Athletic Profile/ });
  if (await profileTab.isVisible()) await profileTab.click();
  await page.getByLabel("Weigh-in now").fill("181.4");
  await page.getByRole("region", { name: /Body weight/ }).getByRole("button", { name: "Save" }).click();
  await expect(page.getByText("Logged 181.4 lbs.")).toBeVisible();
  await expect(page.getByRole("region", { name: /Body weight/ })).toContainText("181.4 lbs");

  const activitiesTab = page.getByRole("button", { name: /Activities/ });
  if (await activitiesTab.isVisible()) await activitiesTab.click();
  await page.getByRole("link", { name: "Log basketball" }).click();
  await expect(page).toHaveURL(/\/basketball$/);

  await page.getByRole("button", { name: /Repeat last session/ }).click();
  await expect(field(page, "Duration (minutes)")).toHaveValue("75");
  await expect(field(page, "Games")).toHaveValue("4");
  await expect(field(page, "Location")).toHaveValue(court.id);
});

test("the app is installable: manifest, icons and a service worker that leaves the API alone", async ({ request }) => {
  const manifest = await (await request.get("/manifest.webmanifest")).json();
  expect(manifest.display).toBe("standalone");
  expect(manifest.icons.map((i: { sizes: string }) => i.sizes)).toEqual(expect.arrayContaining(["192x192", "512x512"]));
  for (const icon of manifest.icons) expect((await request.get(icon.src)).status()).toBe(200);
  const sw = await request.get("/sw.js");
  expect(sw.status()).toBe(200);
  expect(await sw.text()).not.toContain("/api/logs");
  expect((await request.get("/api/nope")).status()).toBe(404);
});
