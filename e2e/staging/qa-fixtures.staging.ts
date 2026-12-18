import { expect, test } from "@playwright/test";

const app = "https://tryumph-qa.mackenzie-anne-ryan.workers.dev";
const database = "https://nrnivekaxbmkkpvyuwyp.supabase.co";
function targets() {
  if (process.env["TRYUMPH_ISOLATED_STAGING_CONFIRMED"] !== "yes" ||
    process.env["TRYUMPH_STAGING_ORIGIN"] !== app || process.env["TRYUMPH_STAGING_SUPABASE_URL"] !== database)
    throw new Error("Use the exact approved Tryumph QA targets");
  const mode = process.env["TRYUMPH_QA_FIXTURE_CASE"] ?? "closed";
  if (!["closed","membership","recording"].includes(mode)) throw new Error("Unknown fixture case");
  if (mode !== "closed" && process.env["TRYUMPH_QA_FIXTURE_READ_APPROVED"] !== "yes")
    throw new Error("The approved provider read window must be confirmed");
  return mode;
}

test("QA fixture routes expose only scoped, approved read state", async ({ page, context }) => {
  const mode = targets();
  const accounts = JSON.parse(process.env["TRYUMPH_QA_ACCOUNTS_JSON"] ?? "{}") as Record<string, {
    email: string; password: string; id: string;
  }>;
  const fixture = accounts[mode === "recording" ? "VERIFIED_TRAINER_A" : "MEMBER_A"];
  if (!fixture?.email || !fixture.password || !fixture.id) throw new Error("Use the assigned synthetic fixture");
  await context.route("**/*", async (route) => {
    const origin = new URL(route.request().url()).origin;
    return origin === app || origin === database ? route.continue() : route.abort();
  });
  await page.goto(app + "/account");
  await expect(page.locator("html")).toHaveAttribute("data-hydrated", "true");
  await page.getByRole("button", { name: "Already have an account? Sign in" }).click();
  await page.getByPlaceholder("Email", { exact: true }).fill(fixture.email);
  await page.getByPlaceholder("Password", { exact: true }).fill(fixture.password);
  const auth = page.waitForResponse((response) => {
    const target = new URL(response.url());
    return target.origin === database && target.pathname === "/auth/v1/token" &&
      target.searchParams.get("grant_type") === "password";
  });
  await page.getByRole("button", { name: "Sign in", exact: true }).last().click();
  const response = await auth;
  expect(response.ok() && (await response.json())?.user?.id === fixture.id, "confirmed synthetic identity").toBe(true);
  if (mode !== "recording") {
    await page.goto(app + "/qa-membership");
    await page.getByRole("button", { name: "Check membership fixture" }).click();
    if (mode === "closed") {
      await expect(page.getByRole("alert")).toContainText("Could not confirm");
      await expect(page.getByRole("button", { name: "Create or resume sandbox checkout" })).toHaveCount(0);
    } else await expect(page.getByRole("status")).toContainText(/active membership access|Membership access active/i);
  }
  if (mode !== "membership") {
    await page.goto(app + "/qa-recording");
    await page.getByRole("button", { name: "Check recording fixture" }).click();
    if (mode === "closed") {
      await expect(page.getByRole("alert")).toContainText("Could not confirm");
      await expect(page.getByRole("button", { name: "Join recording room" })).toHaveCount(0);
    } else await expect(page.getByRole("status")).toContainText("Capture");
  }
});
