import { expect, test } from "@playwright/test";
import { restrictStagingNetwork } from "./staging-network";
import { accounts, signInFixture, stageSettings } from "./staging-accounts";

for (const account of accounts) {
  test(`staging ${account} can authenticate with its own fixture`, async ({
    context,
    page,
  }) => {
    const { app, supabase } = stageSettings();
    await restrictStagingNetwork(context, app.origin, supabase.origin);
    await signInFixture(page, app, supabase, account);
    // Use the canonical deep link. Playwright only intercepts the first
    // request of a redirect, which would leave the proxy transport on /admin.
    await page.goto(new URL("/admin?section=overview", app).href);
    if (account === "FOUNDER") {
      await expect(
        page.getByRole("heading", { name: "Tryumph HQ", exact: true }).first(),
      ).toBeVisible();
    } else {
      await expect(
        page.getByRole("heading", { name: "Admins only" }),
      ).toBeVisible();
    }
    await context.unrouteAll({ behavior: "wait" });
  });
}

test("staging clears Founder HQ access after a same-browser member switch", async ({ context, page }) => {
  test.setTimeout(90000);
  const { app, supabase } = stageSettings();
  await restrictStagingNetwork(context, app.origin, supabase.origin);
  await signInFixture(page, app, supabase, "FOUNDER");
  await page.goto(new URL("/admin?section=overview", app).href);
  await expect(page.getByRole("heading", { name: "Tryumph HQ", exact: true }).first()).toBeVisible();
  await page.goto(new URL("/account", app).href);
  await page.getByRole("button", { name: "Sign out", exact: true }).click();
  await expect(page.getByRole("button", { name: "Already have an account? Sign in" })).toBeVisible();
  await signInFixture(page, app, supabase, "MEMBER_B");
  await page.goto(new URL("/admin?section=overview", app).href);
  await expect(page.getByRole("heading", { name: "Admins only" })).toBeVisible();
  await expect(page.getByRole("heading", { name: "Tryumph HQ", exact: true })).toHaveCount(0);
});
