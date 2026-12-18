import { expect, test, type Page } from "@playwright/test";

const fixtureOrigin = "http://127.0.0.1:43179";
const userId = "a1980000-0000-4000-8000-000000000041";
const longText = "LongSyntheticReviewText".repeat(12);
const rolePaths = {
  visitor: [
    "/", "/live", "/on-demand", "/programs", "/trainers", "/trybes",
    "/wallet", "/account", "/for-trainers", "/contact", "/school", "/terms", "/privacy",
    "/about", "/policies/accessibility", "/welcome", "/shop", "/nutrition",
  ],
  member: ["/account", "/wallet", "/live", "/on-demand", "/programs", "/trybes"],
  trainer: [
    "/studio", "/studio?section=settings", "/studio?section=live-studio",
    "/studio?section=live-studio&view=recordings", "/studio?section=content-library",
    "/studio?section=content-library&view=visibility", "/studio?section=programs",
    "/studio?section=programs&view=offers", "/studio?section=trybe-community",
    "/studio?section=messages-partnerships", "/studio?section=analytics",
    "/studio?section=bookings-clients", "/studio?section=earnings-payouts",
    "/studio?section=marketing-spotlight", "/studio?section=creator-perks",
    "/studio?section=tryumph-school", "/studio?section=settings&view=credentials",
    "/studio?section=settings&view=preferences", "/studio?section=live-studio&view=classes",
    "/studio?section=live-studio&view=subscriber", "/studio?section=live-studio&view=sessions",
    "/studio?section=live-studio&view=calendar", "/studio?section=content-library&view=playlists",
    "/studio?section=content-library&view=comments", "/studio?section=programs&view=legacy",
    "/studio?section=trybe-community&view=comments", "/studio?section=trybe-community&view=store",
    "/studio?section=messages-partnerships&view=partnerships",
    "/studio?section=messages-partnerships&view=coaching", "/studio?section=analytics&view=programs",
    "/studio?section=analytics&view=demand", "/studio?section=analytics&view=sponsorships",
    "/studio?section=bookings-clients&view=clients",
  ],
  admin: [
    "/admin", "/admin?section=reviews", "/admin?section=operations",
    "/admin?section=creators", "/admin?section=safety", "/admin?section=growth",
  ],
} as const;

async function expectLayout(page: Page, path: string) {
  const url = page.url();
  const primaryHeading = page.getByRole("main").getByRole("heading", { level: 1 }).first();
  await expect(primaryHeading, path).toBeVisible();
  const heading = await primaryHeading.textContent();
  for (const width of [320, 768, 1440]) {
    await page.setViewportSize({ width, height: 850 });
    // Allow viewport changes and media queries to paint before checking bounds.
    await page.evaluate(() => new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve))));
    await expect(page).toHaveURL(url);
    await expect(primaryHeading).toHaveText(heading ?? "");
    const overflow = await page.evaluate(() => {
      const root = document.documentElement;
      if (root.scrollWidth <= root.clientWidth + 1) return null;
      return {
        viewport: root.clientWidth,
        document: root.scrollWidth,
        elements: [...document.querySelectorAll("main *")]
          .filter((element) => element.getBoundingClientRect().right > root.clientWidth + 1)
          .slice(0, 8).map((element) => `${element.tagName}.${element.className}`),
      };
    });
    expect.soft(overflow, `${path} at ${width}px`).toBeNull();
  }
}

for (const [role, paths] of Object.entries(rolePaths)) {
  test(`launch routes fit narrow, tablet and desktop widths for ${role}`, async ({ page, context, baseURL }) => {
    test.setTimeout(240_000);
    let validBounds = false;
    let insuranceReads = 0;
    const duplicateKeys: string[] = [];
    if (role === "admin") page.on("console", (message) => {
      if (message.type() === "error" && message.text().includes("two children with the same key")) {
        duplicateKeys.push(new URL(page.url()).pathname + new URL(page.url()).search);
      }
    });
    const user = {
      id: userId, aud: "authenticated", role: "authenticated", email: "layout@qa.invalid",
      app_metadata: {}, user_metadata: {},
    };
    if (role !== "visitor") {
      const exp = Math.floor(Date.now() / 1000) + 3600;
      const token = [
        Buffer.from(JSON.stringify({ alg: "HS256", typ: "JWT" })).toString("base64url"),
        Buffer.from(JSON.stringify({ exp, sub: userId, role: "authenticated" })).toString("base64url"),
        "layout-fixture",
      ].join(".");
      await context.addInitScript((session) => localStorage.setItem("sb-127-auth-token", JSON.stringify(session)), {
        access_token: token, refresh_token: "layout-fixture", expires_at: exp, user,
      });
    }
    await context.route("**/*", async (route) => {
      const url = new URL(route.request().url());
      if (url.origin === baseURL) return route.continue();
      if (url.origin !== fixtureOrigin) return route.abort();
      const headers = { "access-control-allow-origin": "*" };
      const reply = (json: unknown) => route.fulfill({ headers, json });
      switch (url.pathname) {
        case "/auth/v1/user": return reply(user);
        case "/rest/v1/profiles":
          return reply({ id: userId, name: "Synthetic account", role: role === "trainer" ? "trainer" : "member", focus_tags: [] });
        case "/rest/v1/rpc/creator_price_limits":
          return reply(validBounds ? { minimum: 50, recommended: 2999, maximum: 1000000 } : []);
        case "/rest/v1/rpc/configure_creator_prices":
          throw new Error("Layout acceptance must not save pricing changes");
        case "/rest/v1/rpc/read_member_education_desk":
          return reply({ editor: role === "admin", reviewer: false,
            author_scopes: role === "trainer" ? ["fitness_education"] : [], items: [] });
        case "/rest/v1/trainer_insurance_evidence": {
          if (role !== "trainer") return reply([]);
          // PostgREST retries 503 internally. Use an error returned to the screen.
          if (++insuranceReads === 1) return route.fulfill({ headers, status: 500, json: { message: "Synthetic read failure" } });
          return reply([{
            id: userId, issuer: "Synthetic insurance evidence", expires_on: "2099-01-01",
            status: "rejected", review_note: "Please supply the updated synthetic document.",
          }]);
        }
        case "/rest/v1/rpc/has_role": return reply(role === "admin");
        case "/rest/v1/rpc/trainer_is_eligible": return reply(role === "trainer");
        case "/rest/v1/certifications":
          return reply(role === "admin" && url.searchParams.get("select") === "*" ? [{
            id: userId, trainer_name: longText, name: "Synthetic certificate", credential_id: longText,
            expires: "2027-06-30", note: "", document_path: "synthetic/document.pdf", status: "pending",
          }] : []);
        case "/rest/v1/trainer_videos":
          return reply(role === "admin" ? [{
            id: userId, user_id: userId, title: longText, review_status: "pending",
            intensity: longText, modification_notes: longText,
          }] : []);
        default: return reply([]);
      }
    });

    for (const path of paths) {
      await page.setViewportSize({ width: 320, height: 850 });
      const response = await page.goto(path, { waitUntil: "domcontentloaded" });
      expect(response?.ok(), path).toBe(true);
      await expect(page.locator("html")).toHaveAttribute("data-hydrated", "true");
      await expect(page.getByRole("main")).toBeVisible();
      if (role === "trainer") {
        await expect(page.getByRole("combobox", { name: "Go to section" })).toBeVisible();
        if (path.includes("view=credentials")) {
          await page.getByText("Professional liability insurance", { exact: true }).press("Enter");
          const insurance = page.getByRole("region", { name: "My insurance evidence" });
          await expect(insurance.getByRole("alert")).toContainText("Could not load insurance evidence");
          await expect(insurance.getByRole("button", { name: "Download private evidence" })).toHaveCount(0);
          await insurance.getByRole("button", { name: "Retry insurance evidence" }).press("Enter");
          await expect(insurance.getByText(/Please supply the updated synthetic document/)).toBeVisible();
          await expect(insurance.getByRole("button", { name: "Download private evidence" })).toBeEnabled();
          await expect(insurance.getByLabel("Private policy document")).toBeVisible();
        }
        if (path.includes("section=tryumph-school")) {
          const desk = page.getByRole("region", { name: "Fitness education review" });
          await desk.getByRole("button", { name: "Open reviewer workspace" }).press("Enter");
          await desk.getByRole("button", { name: "Create resource draft" }).press("Enter");
          await expect(desk.getByLabel("Resource title")).toBeVisible();
          await expect(desk.getByRole("combobox", { name: "Required review scope" })).toHaveValue("fitness_education");
          await expect(desk.getByRole("option", { name: "Clinical education" })).toHaveCount(0);
          await expect(desk.getByRole("button", { name: /publish/i })).toHaveCount(0);
        }
      } else if (role === "admin") {
        await expect(page.getByRole("combobox", { name: "HQ section" })).toBeVisible();
        if (path.includes("section=reviews")) {
          const queue = page.getByRole("region", { name: "Workout video approvals" });
          await expect(queue.getByText(longText, { exact: true }).first()).toBeVisible();
          await expect(queue.getByRole("button", { name: "Approve", exact: true })).toHaveCount(0);
          await queue.getByText("Review workout video", { exact: true }).press("Enter");
          await expect(queue.getByRole("textbox", { name: "Review notes" })).toBeVisible();
          await page.getByText("Review credential", { exact: true }).press("Enter");
          await expect(page.getByRole("textbox", { name: "Credential review notes" })).toBeVisible();
          await page.getByText("Review trainer insurance", { exact: true }).press("Enter");
          await expect(page.getByText("No insurance evidence is waiting for review.")).toBeVisible();
        }
        if (path.includes("section=creators")) {
          const pricing = page.getByRole("region", { name: "Monthly offer price bounds" });
          await expect(pricing.getByRole("alert")).toContainText("Could not load current price bounds");
          await expect(pricing.getByRole("button", { name: "Save bounds" })).toHaveCount(0);
          validBounds = true;
          await pricing.getByRole("button", { name: "Retry price bounds" }).press("Enter");
          await pricing.getByText("Edit monthly price bounds", { exact: true }).press("Enter");
          await expect(pricing.getByRole("spinbutton", { name: "recommended (USD)" })).toHaveValue("29.99");
          await pricing.getByRole("spinbutton", { name: "recommended (USD)" }).fill("0.50");
          await pricing.getByRole("spinbutton", { name: "minimum (USD)" }).fill("10");
          await pricing.getByRole("button", { name: "Save bounds" }).press("Enter");
          await expect(pricing.getByRole("alert")).toContainText("recommended price must be between");
        }
        if (path.includes("section=growth")) {
          await expect(page.getByRole("button", { name: "Add sponsor campaign" })).toHaveCount(0);
          await page.getByText("Manage sponsor campaigns", { exact: true }).press("Enter");
          const campaigns = page.getByRole("region", { name: "Water-break sponsor campaigns" });
          await expect(campaigns.getByRole("button", { name: "Retry sponsor campaigns" })).toBeVisible();
          await expect(campaigns.getByRole("button", { name: "Add sponsor campaign" })).toHaveCount(0);

        }
      } else if (role === "member" && path === "/account") {
        await expect(page.getByRole("button", { name: "Sign out", exact: true })).toBeVisible();
      }
      await expectLayout(page, path);
      if (role === "admin" && path.includes("section=reviews")) {
        await expect(page.getByRole("textbox", { name: "Review notes", exact: true })).toBeVisible();
        await expect(page.getByRole("textbox", { name: "Credential review notes" })).toBeVisible();
      }
    }
    expect(duplicateKeys, "HQ sections have unique owner-scoped component keys").toEqual([]);
  });
}
