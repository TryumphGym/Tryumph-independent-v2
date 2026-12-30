import { expect, test, type Page } from "@playwright/test";
import { signInFixture, stageSettings } from "./staging-accounts";
import { restrictStagingNetwork } from "./staging-network";

const mobile = { width: 390, height: 844 };

async function open(page: Page, app: URL, path: string) {
  await page.goto(new URL(path, app).href);
  await expect(page.locator("html")).toHaveAttribute("data-hydrated", "true");
}

async function expectFits(page: Page) {
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
}

test.beforeEach(async ({ context }) => {
  const { app, supabase } = stageSettings();
  await restrictStagingNetwork(context, app.origin, supabase.origin);
});

test("mobile registration requires adult attestation before enabling submission", async ({ page }) => {
  const { app } = stageSettings();
  await page.setViewportSize(mobile);
  await open(page, app, "/account");
  await page.getByRole("textbox", { name: "Your name" }).fill("Synthetic QA");
  await page.getByRole("textbox", { name: "Email", exact: true }).fill("no-delivery@example.invalid");
  await page.getByLabel("Password", { exact: true }).fill("qa-form-only-not-submitted");
  const submit = page.locator('button[type="submit"]');
  const adult = page.getByRole("checkbox", { name: "I confirm that I am 18 or older." });
  for (const role of ["Member", "Trainer"]) {
    await page.getByRole("button", { name: role, exact: true }).click();
    await expect(submit).toBeDisabled();
    await adult.check();
    await expect(submit).toBeEnabled();
    await adult.uncheck();
    await expect(submit).toBeDisabled();
    await expect(page.getByRole("button", { name: "Continue with Google" })).toHaveCount(0);
  }
  await page.getByRole("button", { name: "Already have an account? Sign in" }).click();
  await expect(page.getByRole("heading", { name: "Sign in", exact: true })).toBeVisible();
  await expectFits(page);
});

test("mobile public workout and live discovery can clear independently selected filters", async ({ page }) => {
  const { app } = stageSettings();
  await page.setViewportSize(mobile);
  await open(page, app, "/on-demand");
  const workouts = page.getByRole("searchbox", { name: "Search workouts" });
  await workouts.fill("synthetic search");
  await page.getByText("Goals, life stages & accessibility", { exact: true }).first().click();
  const strength = page.getByRole("checkbox", { name: "Strength training", exact: true }).first();
  await strength.check();
  await page.getByRole("button", { name: "Clear workout filters" }).press("Enter");
  await expect(workouts).toHaveValue("");
  await expect(strength).not.toBeChecked();
  await expectFits(page);

  await open(page, app, "/live");
  const classes = page.getByRole("searchbox", { name: "Search live classes" });
  const date = page.getByLabel("Class date");
  await classes.fill("synthetic search");
  await date.fill("2027-01-01");
  await page.getByRole("button", { name: "Clear live class filters" }).press("Enter");
  await expect(classes).toHaveValue("");
  await expect(date).toHaveValue("");
  await expectFits(page);
});

test("public program price ranges validate and session-only recommendation preferences reset", async ({ page }) => {
  const { app } = stageSettings();
  await open(page, app, "/programs");
  const directory = page.getByRole("region", { name: "Program discovery directory" });
  await directory.getByText("More program filters", { exact: true }).click();
  const min = directory.getByLabel("Minimum price (USD)");
  const max = directory.getByLabel("Maximum price (USD)");
  await min.fill("30");
  await max.fill("10");
  await expect(directory.getByRole("alert").filter({ hasText: "Choose a valid price range." })).toBeVisible();
  await max.fill("40");
  await expect(directory.getByText("Choose a valid price range.")).toHaveCount(0);
  await directory.getByText("Optional recommendations", { exact: true }).click();
  const optIn = directory.getByLabel("Rank programs by preferences I choose here");
  await expect(optIn).not.toBeChecked();
  await optIn.check();
  await directory.getByLabel("Preferred fitness focus").selectOption("strength");
  await directory.getByRole("button", { name: "Clear program filters" }).click();
  await expect(min).toHaveValue("");
  await expect(max).toHaveValue("");
  await expect(optIn).not.toBeChecked();
});

test("unknown public workout links do not open playback or a purchase", async ({ page }) => {
  const { app } = stageSettings();
  await open(page, app, "/on-demand?v=93f80000-0000-4000-8000-000000000018");
  await expect(page.getByText("This workout isn’t available in the public library.")).toBeVisible();
  await expect(page.locator("video")).toHaveCount(0);
  await expect(page.getByRole("button", { name: /checkout|buy|purchase/i })).toHaveCount(0);
});

test("hosted Founder HQ opens certification reviews and operations from a keyboard", async ({ page }) => {
  const { app, supabase } = stageSettings();
  await signInFixture(page, app, supabase, "FOUNDER");
  await open(page, app, "/admin?section=reviews&destination=hq-certifications");
  await expect(page.getByRole("heading", { name: "Approvals", exact: true })).toBeVisible();
  await expect(page.locator("#hq-certifications")).toBeVisible();
  await page.getByRole("button", { name: "Payments & operations", exact: true }).press("Enter");
  const operations = page.getByRole("heading", { name: "Payments & operations", exact: true });
  await expect(operations).toBeFocused();
  await expect(page).toHaveURL(/section=operations/);
  await page.goBack();
  await expect(page).toHaveURL(/section=reviews&destination=hq-certifications/);
  await expect(page.locator("#hq-certifications")).toBeFocused();
});

test("community public discovery selection follows navigation and reload", async ({ page }) => {
  const { app } = stageSettings();
  await page.setViewportSize(mobile);
  await open(page, app, "/trybes");
  const feeds = page.getByRole("navigation", { name: "Community feeds" });
  await expect(feeds.getByRole("link", { name: "Joined Trybes" })).toHaveAttribute("aria-current", "page");
  const discovery = feeds.getByRole("link", { name: "Public discovery" });
  await discovery.press("Enter");
  await expect(discovery).toHaveAttribute("aria-current", "page");
  await expect(page.getByRole("region", { name: "Trybe feed" })).toBeVisible();
  await page.reload();
  await expect(discovery).toHaveAttribute("aria-current", "page");
  await expectFits(page);
});

test("verified trainer switches Studio tools on mobile and reaches the empty video library", async ({ page }) => {
  const { app, supabase } = stageSettings();
  await page.setViewportSize(mobile);
  await signInFixture(page, app, supabase, "ZERO_VIDEO_TRAINER");
  const sections = page.getByLabel("Go to section", { exact: true });
  await expect(sections).toBeVisible();
  await expect(page.getByText("Verified trainer", { exact: true })).toBeVisible();
  await sections.selectOption("Content Library");
  await expect(page.getByRole("heading", { name: "Content Library", level: 1 })).toBeVisible();
  await expect(page.getByRole("heading", { name: "Your library (0)", exact: true })).toBeVisible();
  await expectFits(page);
  await sections.selectOption("Earnings & Payouts");
  await expect(page.getByRole("heading", { name: "Earnings & Payouts", level: 1, exact: true })).toBeVisible();
  await expect(page.getByRole("heading", { name: "Your library (0)", exact: true })).toHaveCount(0);
  await expectFits(page);
});

test("expired trainer can reach settings while publishing remains paused", async ({ page }) => {
  const { app, supabase } = stageSettings();
  await signInFixture(page, app, supabase, "EXPIRED_TRAINER");
  await expect(page.getByRole("alert").filter({ hasText: "Trainer certifications expired — activity paused" })).toBeVisible();
  await expect(page.getByRole("button", { name: "Upload workout", exact: true })).toHaveCount(0);
  const sections = page.getByRole("navigation", { name: "Studio sections" });
  await sections.getByRole("button", { name: "Live Studio", exact: true }).press("Enter");
  await expect(page.getByText("New uploads and live hosting require current verified credentials.")).toBeVisible();
  await expect(page.getByRole("heading", { name: "Schedule a live class", exact: true })).toHaveCount(0);
  await sections.getByRole("button", { name: "Content Library", exact: true }).press("Enter");
  await expect(page.getByRole("heading", { name: "Upload a workout", exact: true })).toHaveCount(0);
  await sections.getByRole("button", { name: "Settings", exact: true }).press("Enter");
  await expect(page.getByRole("heading", { name: "Settings", level: 1 })).toBeFocused();
  await expect(page.getByRole("heading", { name: "My Trainer Profile", exact: true })).toBeVisible();
});

test("member can navigate private goals, progress, calendar and coaching from the account workspace", async ({ page }) => {
  const { app, supabase } = stageSettings();
  await page.setViewportSize(mobile);
  await signInFixture(page, app, supabase, "MEMBER_A");
  await open(page, app, "/account");
  const nav = page.getByRole("navigation", { name: "Jump to an account section" });
  await expect(nav).toBeVisible();
  await nav.getByText("Jump to an account section", { exact: true }).press("Enter");
  for (const [label, id] of [
    ["Fitness goals", "fitness-goals"], ["Private progress", "private-progress-history"],
    ["Calendar", "fitness-calendar"], ["Coaching", "account-coaching"],
  ] as const) {
    await nav.getByRole("link", { name: label, exact: true }).press("Enter");
    await expect(page.locator("#" + id)).toBeFocused();
    await expect(page.locator("#" + id)).toBeInViewport();
  }
  await expectFits(page);
});

test("public trainer directory searches verified results and recovers from no matches", async ({ page }) => {
  const { app } = stageSettings();
  const response = page.waitForResponse((result) => {
    const url = new URL(result.url());
    return url.origin === app.origin && url.pathname === "/api/public/trainers";
  });
  await open(page, app, "/trainers");
  const result = await response;
  expect(result.ok()).toBe(true);
  const catalog = (await result.json()).trainers as {
    id: string;
    qualifications: string[];
  }[];
  const profile = catalog.find((trainer) => trainer.qualifications.length > 0);
  expect(profile !== undefined, "A verified synthetic public profile is available").toBe(true);
  if (!profile) throw new Error("No verified synthetic public profile.");
  const search = page.getByRole("searchbox", { name: "Search trainers" });
  await search.fill("no-match-qa-5d89d1");
  await expect(page.getByText("No verified coaches match those filters yet.")).toBeVisible();
  await search.fill("");
  await expect(page.getByText(/verified trainers match your filters/)).toBeVisible();

  await open(page, app, `/trainers/${profile.id}`);
  await expect(page.getByText("Independently verified current qualifications", { exact: true })).toBeVisible();
  await expect(page.getByText("Self-described areas of focus", { exact: true })).toBeVisible();
  for (const qualification of profile.qualifications) {
    const present = await page.getByText(qualification, { exact: true }).first().isVisible();
    expect(present, "An approved qualification appears in the public profile").toBe(true);
  }
});

test("anonymous wallet, account and community routes do not surface private workflows", async ({ page }) => {
  const { app } = stageSettings();
  await open(page, app, "/wallet");
  await expect(page.getByText("Sign in to see your balance.")).toBeVisible();
  await expect(page.getByRole("heading", { name: "History", exact: true })).toHaveCount(0);
  await page.getByRole("link", { name: /Sign in to buy/ }).first().press("Enter");
  await expect(page).toHaveURL(/\/account/);
  await expect(page.getByRole("heading", { name: "Create your account" })).toBeVisible();
  await expect(page.getByRole("navigation", { name: "Jump to an account section" })).toHaveCount(0);

  await open(page, app, "/trybes");
  await expect(page.getByRole("region", { name: "Friend conversation" })).toHaveCount(0);
  await expect(page.locator("#trybe-messages")).toHaveCount(0);
});

test("Founder HQ distinguishes release evidence and operational signals", async ({ page }) => {
  const { app, supabase } = stageSettings();
  await page.setViewportSize(mobile);
  await signInFixture(page, app, supabase, "FOUNDER");
  await open(page, app, "/admin?section=overview");
  const nav = page.getByRole("navigation", { name: "Jump to a Founder report" });
  await nav.getByText("Jump to a Founder report", { exact: true }).press("Enter");
  await nav.getByRole("link", { name: "Launch readiness" }).press("Enter");
  await expect(page.locator("#hq-overview-readiness")).toBeFocused();
  const readiness = page.getByRole("region", { name: "Documented launch readiness" });
  for (const label of ["Implemented", "Hosted acceptance", "Release-ready"]) {
    await expect(readiness.getByText(label, { exact: true })).toBeVisible();
  }
  await readiness.getByLabel("Implementation milestone").selectOption("100");
  await expect(readiness.getByRole("status").filter({ hasText: /requirements to the 100% implementation milestone/ })).toBeVisible();
  await readiness.getByText("Progress by product area", { exact: true }).press("Enter");
  await expect(readiness.getByRole("progressbar").nth(1)).toBeVisible();
  await expect(page.getByRole("heading", { name: "Operational alerts", exact: true })).toBeVisible();
  await expectFits(page);
});
