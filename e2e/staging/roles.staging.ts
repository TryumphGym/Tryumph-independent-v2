import { expect, test, type Page } from "@playwright/test";
import { restrictStagingNetwork } from "./staging-network";

const accounts = [
  "MEMBER_A",
  "MEMBER_B",
  "SUBSCRIBER",
  "VERIFIED_TRAINER_A",
  "VERIFIED_TRAINER_B",
  "ZERO_VIDEO_TRAINER",
  "UNVERIFIED_TRAINER",
  "EXPIRED_TRAINER",
  "RESTRICTED_MEMBER",
  "FOUNDER",
] as const;

function stageSettings() {
  const app = new URL(process.env["TRYUMPH_STAGING_ORIGIN"] ?? "");
  const supabase = new URL(process.env["TRYUMPH_STAGING_SUPABASE_URL"] ?? "");
  const production =
    /(^|\.)(tryumphgym\.com|ptdoswinanmsldyefsjs\.supabase\.co)$/i;
  if (
    process.env["TRYUMPH_ISOLATED_STAGING_CONFIRMED"] !== "yes" ||
    app.protocol !== "https:" ||
    supabase.protocol !== "https:" ||
    app.origin === supabase.origin ||
    production.test(app.hostname) ||
    production.test(supabase.hostname)
  ) {
    throw new Error(
      "Configure and confirm isolated staging app and Supabase origins.",
    );
  }
  return { app, supabase };
}

async function signInFixture(
  page: Page,
  app: URL,
  supabase: URL,
  account: (typeof accounts)[number],
) {
  let fixtures: Partial<Record<(typeof accounts)[number], {
    email: string; password: string; id: string;
  }>>;
  try {
    fixtures = JSON.parse(process.env["TRYUMPH_QA_ACCOUNTS_JSON"] ?? "{}");
  } catch {
    throw new Error("The staging account secret must contain a JSON object.");
  }
  const fixture = fixtures[account];
  if (!fixture?.email || !fixture.password || !fixture.id)
    throw new Error(`Missing credentials or expected ID for ${account}`);
  await page.goto(new URL("/account", app).href);
  await expect(page.locator("html")).toHaveAttribute("data-hydrated", "true");
  await page
    .getByRole("button", { name: "Already have an account? Sign in" })
    .click();
  try {
    await page.getByPlaceholder("Email", { exact: true }).fill(fixture.email);
    await page
      .getByPlaceholder("Password", { exact: true })
      .fill(fixture.password);
  } catch {
    throw new Error(`Could not fill the sign-in form for ${account}`);
  }
  const responsePromise = page.waitForResponse((response) => {
    const url = new URL(response.url());
    return (
      url.origin === supabase.origin &&
      url.pathname === "/auth/v1/token" &&
      url.searchParams.get("grant_type") === "password" &&
      response.request().method() === "POST"
    );
  });
  const [response] = await Promise.all([
    responsePromise,
    page.getByRole("button", { name: "Sign in", exact: true }).last().click(),
  ]);
  const identity = response.ok() ? (await response.json())?.user?.id : null;
  expect(
    identity === fixture.id,
    "The authenticated identity must match the assigned fixture",
  ).toBe(true);

  if (account === "FOUNDER") {
    await expect(page).not.toHaveURL(new URL("/account", app).href, { timeout: 25000 });
  } else {
    const landing = account.includes("TRAINER") ? "/studio" : "/";
    await expect(page).toHaveURL(new URL(landing, app).href, { timeout: 25000 });
  }
}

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
