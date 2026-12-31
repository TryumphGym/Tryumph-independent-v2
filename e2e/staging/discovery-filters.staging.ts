import { expect, test } from "@playwright/test";
import { signInFixture, stageSettings } from "./staging-accounts";
import { restrictStagingNetwork } from "./staging-network";

const publicDirectories = [
  ["/on-demand", "Search workouts", "Quick workout filters", "15 min or less", "Active workout filters", "Clear workout filters", "More workout filters"],
  ["/live", "Search live classes", "Quick live filters", "Scheduled", "Active live class filters", "Clear live class filters", "More live filters"],
  ["/programs", "Search programs", "Quick program filters", "Free", "Active program filters", "Clear program filters", "More program filters"],
  ["/trainers", "Search trainers", "Quick trainer filters", "Workouts", "Active trainer filters", "Clear all filters", "More trainer filters"],
] as const;

test("mobile workout, live, program, trainer and member Trybe directories expose search and reset both active filters", async ({ context, page }) => {
  test.setTimeout(120_000);
  const { app, supabase } = stageSettings();
  await restrictStagingNetwork(context, app.origin, supabase.origin);
  await page.setViewportSize({ width: 390, height: 844 });
  for (const [path, input, quick, option, active, clear, more] of publicDirectories) {
    await page.goto(new URL(path, app).href);
    await expect(page.locator("html")).toHaveAttribute("data-hydrated", "true");
    await verifyDirectoryFilters(input, quick, option, active, clear, more);
  }

  await signInFixture(page, app, supabase, "SUBSCRIBER");
  await page.goto(new URL("/trybes", app).href);
  await expect(page.locator("html")).toHaveAttribute("data-hydrated", "true");
  await page.getByText("Find more Trybes to join", { exact: false }).first().press("Enter");
  await verifyDirectoryFilters("Search member Trybes", "Quick Trybe filters", "Approval required", "Active Trybe filters", "Clear Trybe filters", "More discovery options");

  async function verifyDirectoryFilters(input: string, quick: string, option: string, active: string, clear: string, more: string) {
    const search = page.getByRole("searchbox", { name: input, exact: true });
    await expect(search).toBeVisible();
    await search.fill("QA discovery match");
    const quickFilters = page.getByRole("group", { name: quick, exact: true });
    const numberOfChoices = await quickFilters.getByRole("button").count();
    expect(numberOfChoices).toBeGreaterThanOrEqual(3);
    expect(numberOfChoices).toBeLessThanOrEqual(4);
    const choice = quickFilters.getByRole("button", { name: option, exact: true });
    await choice.press("Enter");
    const filters = page.getByRole("group", { name: active, exact: true });
    await expect(filters.getByRole("status")).toHaveText("2 active filters");
    await expect(choice).toHaveAttribute("aria-pressed", "true");
    const disclosure = page.locator("summary").filter({ hasText: new RegExp("^" + more + "$") });
    const advanced = disclosure.locator("xpath=..");
    await expect(advanced).toHaveJSProperty("open", false);
    await disclosure.press("Enter");
    await expect(advanced).toHaveJSProperty("open", true);
    await disclosure.press("Enter");
    await expect(advanced).toHaveJSProperty("open", false);

    const searchChip = filters.getByRole("button", { name: "Remove Search: QA discovery match filter", exact: true });
    await searchChip.press("Enter");
    await expect(search).toHaveValue("");
    await expect(filters.getByRole("status")).toHaveText("1 active filter");
    await expect(choice).toHaveAttribute("aria-pressed", "true");
    await search.fill("QA discovery match");
    await expect(filters.getByRole("status")).toHaveText("2 active filters");
    await filters.getByRole("button", { name: clear, exact: true }).press("Enter");
    await expect(search).toHaveValue("");
    await expect(choice).toHaveAttribute("aria-pressed", "false");
    await expect(filters).toHaveCount(0);
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
  }
});
