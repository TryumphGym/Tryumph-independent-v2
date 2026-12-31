import { expect, test } from "@playwright/test";
import { signInFixture, stageSettings } from "./staging-accounts";
import { restrictStagingNetwork } from "./staging-network";

test("QA financial and provider ingress boundaries stay closed @qa-gates", async ({ request }) => {
  const { app } = stageSettings();
  const hooks = [
    ["ads/live-sponsor", 404],
    ["stripe", 401],
    ["stripe/connect", 401],
    ["stripe/connect-v2", 404],
    ["livekit", 401],
  ] as const;
  await Promise.all(hooks.map(async ([route, status]) => {
    const response = await request.post(new URL(`/api/public/webhooks/${route}`, app).href, {
      data: {},
      maxRedirects: 0,
    });
    expect(response.status(), `Unsigned ${route}`).toBe(status);
    if (route === "ads/live-sponsor") expect(await response.text()).toBe("Not found");
  }));
});

test("guest Wallet lists no checkout actions under the QA collection hold @qa-gates", async ({ page, context }) => {
  const { app, supabase } = stageSettings();
  await restrictStagingNetwork(context, app.origin, supabase.origin);
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto(new URL("/wallet", app).href);
  await expect(page.getByRole("heading", { name: "Wallet", exact: true })).toBeVisible();
  await expect(page.getByText("New token purchases are currently unavailable.", { exact: true })).toBeVisible();
  await expect(page.getByRole("link", { name: /sign in to buy/i })).toHaveCount(0);
  await expect(page.getByRole("button", { name: /buy.*token/i })).toHaveCount(0);
  await expect(page.getByRole("heading", { name: "History", exact: true })).toHaveCount(0);
});

test("signed-in Wallet retains private history with checkout paused @qa-gates", async ({ page, context }) => {
  const { app, supabase } = stageSettings();
  await restrictStagingNetwork(context, app.origin, supabase.origin);
  await signInFixture(page, app, supabase, "MEMBER_A");
  await page.goto(new URL("/wallet", app).href);
  await expect(page.getByText("New token purchases are currently unavailable.", { exact: true })).toBeVisible();
  await expect(page.getByRole("heading", { name: "History", exact: true })).toBeVisible();
  await expect(page.getByRole("button", { name: /buy.*token/i })).toHaveCount(0);
  await expect(page.getByRole("link", { name: /sign in to buy/i })).toHaveCount(0);
});
