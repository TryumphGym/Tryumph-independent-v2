import { expect, test } from "@playwright/test";

const owner = "6ec1813d-4bc6-4e48-add6-9904135a8101";
const fixtureApi = "http://127.0.0.1:43179";
const fixtureUser = { id: owner, aud: "authenticated", role: "authenticated", email: "qa-fixture@fixture.invalid", app_metadata: {}, user_metadata: {} };

test("QA membership keyboard retry, cancellation confirmation and refreshed access", async ({ page, context, baseURL }) => {
  const expires = Math.floor(Date.now()/1000)+3600;
  const token = [Buffer.from('{"alg":"HS256","typ":"JWT"}').toString("base64url"),
    Buffer.from(JSON.stringify({ sub: owner, exp: expires, role: "authenticated" })).toString("base64url"), "qa-fixture"].join(".");
  await context.addInitScript((value) => localStorage.setItem("sb-127-auth-token", JSON.stringify(value)), {
    access_token: token, refresh_token: "qa-fixture", expires_at: expires, user: fixtureUser,
  });
  let reads = 0;
  let cancellations = 0;
  await context.route("**/*", async (route) => {
    const request = route.request();
    const url = new URL(request.url());
    if (url.origin === fixtureApi) return route.fulfill({
      headers: { "access-control-allow-origin": "*" },
      json: url.pathname === "/auth/v1/user" ? fixtureUser : url.pathname === "/rest/v1/profiles" ?
        { id: owner, name: "Synthetic", role: "member", focus_tags: [] } : [],
    });
    if (url.origin !== baseURL) return route.abort();
    const input = request.postData() ?? "";
    if (request.headers()["x-tsr-serverfn"] !== "true" || !input.includes('"action"') || !input.includes(owner))
      return route.continue();
    if (input.includes('"cancel"')) cancellations++;
    else if (input.includes('"read"') && ++reads === 1)
      return route.fulfill({ status: 503, contentType: "text/plain", body: "Synthetic temporary outage" });
    return route.fulfill({ json: { result: { result: "status", access: true, clockAccess: true,
      order: { state: "confirmed", status: "active", cancellable: cancellations === 0, cancelAtPeriodEnd: cancellations > 0 },
      receipts: [] } } });
  });
  await page.goto("/qa-membership");
  await expect(page.locator("html")).toHaveAttribute("data-hydrated", "true");
  const check = page.getByRole("button", { name: "Check membership fixture" });
  await check.press("Enter");
  await expect(page.getByRole("alert")).toContainText("Could not confirm");
  await check.press("Enter");
  await expect(page.getByRole("status")).toContainText("Membership access active");
  await page.getByRole("button", { name: "Cancel future renewals" }).press("Enter");
  expect(cancellations).toBe(0);
  await expect(page.getByRole("button", { name: "Confirm cancellation at period end" })).toBeFocused();
  await page.getByRole("button", { name: "Keep membership" }).press("Enter");
  await expect(page.getByRole("button", { name: /Confirm cancellation/ })).toHaveCount(0);
  await expect(page.getByRole("button", { name: "Cancel future renewals" })).toBeFocused();
  await page.getByRole("button", { name: "Cancel future renewals" }).press("Enter");
  await page.getByRole("button", { name: "Confirm cancellation at period end" }).press("Enter");
  await expect(page.getByText(/Ends at the close of the paid period/)).toBeVisible();
  await expect(page.getByRole("status")).toContainText("Membership access active");
  expect(cancellations).toBe(1);
});

test("recording route offers a keyboard-operable sign-in action and no controls to guests", async ({ page, context, baseURL }) => {
  await context.route("**/*", async (route) => new URL(route.request().url()).origin === baseURL ? route.continue() : route.abort());
  await page.goto("/qa-recording");
  await expect(page.getByRole("main").getByRole("heading", { name: "QA trainer-only recording" })).toBeVisible();
  await expect(page.getByRole("button", { name: "Check recording fixture" })).toHaveCount(0);
  await expect(page.locator("html")).toHaveAttribute("data-hydrated", "true");
  const signIn = page.getByRole("link", { name: "Sign in to the approved QA account" });
  await expect(signIn).toHaveAttribute("href", "/account");
  await signIn.focus();
  await expect(signIn).toBeFocused();
  await page.keyboard.press("Enter");
  await expect(page).toHaveURL(/\/account$/);
});
