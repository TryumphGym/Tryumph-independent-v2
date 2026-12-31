import { expect, test } from "@playwright/test";

test.beforeEach(async ({ context, baseURL }) => {
  await context.route("**/*", async (route) => {
    const url = new URL(route.request().url());
    if (url.origin === baseURL) return route.continue();
    if (url.origin === "http://127.0.0.1:43179") {
      return route.fulfill({
        json: [],
        headers: { "access-control-allow-origin": "*" },
      });
    }
    return route.abort();
  });
});

test("public workout discovery fits the viewport", async ({ page }) => {
  const response = await page.goto("/on-demand");
  expect(response?.status()).toBe(200);
  await expect(
    page.getByRole("heading", { name: "Find your next workout" }),
  ).toBeVisible();
  expect(
    await page.evaluate(() => document.documentElement.scrollWidth),
  ).toBeLessThanOrEqual(await page.evaluate(() => window.innerWidth));
});

test("anonymous visitors can switch from signup to sign in", async ({
  page,
}) => {
  await page.goto("/account");
  await expect(
    page.getByRole("heading", { name: "Create your account" }),
  ).toBeVisible();
  await expect(page.locator("html")).toHaveAttribute("data-hydrated", "true");
  const google = page.getByRole("button", { name: "Continue with Google" });
  await expect(google).toHaveCount(0);
  await expect(page.getByRole("textbox", { name: "Your name" })).toBeVisible();
  await expect(page.getByRole("textbox", { name: "Email", exact: true })).toBeVisible();
  await expect(page.getByLabel("Password", { exact: true })).toBeVisible();
  await expect(page.getByRole("button", { name: "Member", exact: true })).toHaveAttribute("aria-pressed", "true");
  await expect(page.getByText(/Create and confirm your account by email/)).toBeVisible();
  await page.getByRole("checkbox", { name: "I confirm that I am 18 or older." }).check();
  await expect(google).toHaveCount(0);
  await page
    .getByRole("button", { name: "Already have an account? Sign in" })
    .click();
  await expect(
    page.getByRole("heading", { name: "Sign in", exact: true }),
  ).toBeVisible();
  await expect(google).toBeEnabled();
});

test("anonymous visitors cannot open trainer tools", async ({ page }) => {
  await page.goto("/studio");
  await expect(page.getByText("Sign in with a trainer account")).toBeVisible();
});

test("public wallet pricing links to sign in without displaying a balance or checkout", async ({ page }) => {
  await page.goto("/wallet");
  await expect(page.getByRole("heading", { name: "Wallet", exact: true })).toBeVisible();
  await expect(page.getByText("Sign in to see your balance.")).toBeVisible();
  await expect(page.getByRole("heading", { name: "History", exact: true })).toHaveCount(0);
  await expect(page.getByRole("link", { name: "Sign in to buy 1 token for $5" })).toHaveAttribute("href", "/account");
  await expect(page.getByRole("link", { name: "Sign in to buy 10 tokens for $50" })).toHaveAttribute("href", "/account");
});

test("Studio distinguishes a failed live credential check from ineligibility", async ({ context, page }) => {
  test.setTimeout(120_000);
  const id = "a1980000-0000-4000-8000-000000000002";
  const user = { id, aud: "authenticated", role: "authenticated", email: "trainer@qa.invalid", app_metadata: {}, user_metadata: {} };
  const expiry = Math.floor(Date.now() / 1000) + 3_600;
  const token = [
    Buffer.from(JSON.stringify({ alg: "HS256", typ: "JWT" })).toString("base64url"),
    Buffer.from(JSON.stringify({ sub: id, exp: expiry, role: "authenticated" })).toString("base64url"),
    "local-fixture",
  ].join(".");
  await context.addInitScript((session) => localStorage.setItem("sb-127-auth-token", JSON.stringify(session)), {
    access_token: token, refresh_token: "local-fixture", expires_at: expiry, user,
  });
  let liveChecks = 0;
  let certificationsUnavailable = true;
  let calendarUnavailable = true;
  let playlist = "Fixture Strength Series";
  let programUnavailable = true;
  let protectedRead: "unavailable" | "foreign" | "empty" = "unavailable";
  let orderUnavailable = true;
  let programWorkoutAdded = false;
  const program = { id: "a1980000-0000-4000-8000-000000000013", title: "Synthetic ordered program", description: "", published: false };
  const workout = {
    id: "a1980000-0000-4000-8000-000000000012", user_id: id,
    title: "Synthetic strength workout", category: "Strength", level: "Beginner",
    minutes: 20, path: "fixture/example.mp4", equipment: "", pregnancy_safe: false,
    review_status: "approved", review_note: "", access_scope: "public",
  };
  await context.route("http://127.0.0.1:43179/**", (route) => {
    const { pathname } = new URL(route.request().url());
    const headers = { "access-control-allow-origin": "*" };
    if (pathname === "/auth/v1/user") return route.fulfill({ headers, json: user });
    if (pathname === "/rest/v1/profiles") return route.fulfill({ headers, json: { id, name: "Synthetic Trainer", role: "trainer" } });
    if (pathname === "/rest/v1/certifications" && certificationsUnavailable)
      return route.fulfill({ headers, status: 503, json: { message: "Synthetic certification failure" } });
    if (pathname === "/rest/v1/rpc/trainer_is_eligible" && route.request().postDataJSON().p_live) {
      liveChecks += 1;
      expect(route.request().postDataJSON()).toEqual({ p_live: true, p_user_id: id });
      return liveChecks === 1
        ? route.fulfill({ headers, status: 503, json: { message: "Synthetic failure" } })
        : route.fulfill({ headers, json: liveChecks >= 3 });
    }
    if (pathname === "/rest/v1/rpc/trainer_is_eligible") return route.fulfill({ headers, json: true });
    if (pathname === "/rest/v1/trainer_videos") {
      const filters = new URL(route.request().url()).searchParams;
      if (filters.get("access_scope") === "eq.program" && filters.get("select") === "id,title,review_status,user_id") {
        expect(filters.get("user_id")).toBe(`eq.${id}`);
        if (protectedRead === "unavailable")
          return route.fulfill({ headers, status: 503, json: { message: "Synthetic library failure" } });
        return route.fulfill({ headers, json: protectedRead === "foreign"
          ? [{ ...workout, title: "Foreign hidden workout", user_id: "a1980000-0000-4000-8000-000000000099" }]
          : [] });
      }
      if (route.request().method() === "PATCH") {
        const url = new URL(route.request().url());
        expect(url.searchParams.get("user_id")).toBe(`eq.${id}`);
        expect(url.searchParams.get("playlist")).toBe("eq.Fixture Strength Series");
        playlist = route.request().postDataJSON().playlist;
        return route.fulfill({ headers, json: [{ id: workout.id }] });
      }
      return route.fulfill({ headers, json: [{ ...workout, playlist }] });
    }
    if (pathname === "/rest/v1/trainer_programs" && new URL(route.request().url()).searchParams.get("builder_version") === "eq.1") {
      expect(new URL(route.request().url()).searchParams.get("trainer_id")).toBe(`eq.${id}`);
      return programUnavailable
        ? route.fulfill({ headers, status: 503, json: { message: "Synthetic catalog failure" } })
        : route.fulfill({ headers, json: [program] });
    }
    if (pathname === "/rest/v1/trainer_program_workouts") {
      expect(new URL(route.request().url()).searchParams.get("program_id")).toBe(`eq.${program.id}`);
      return orderUnavailable
        ? route.fulfill({ headers, status: 503, json: { message: "Synthetic program order failure" } })
        : route.fulfill({ headers, json: programWorkoutAdded ? [{ video_id: workout.id, position: 1 }] : [] });
    }
    if (pathname === "/rest/v1/rpc/save_program_workouts") {
      expect(route.request().postDataJSON()).toEqual({ p_program_id: program.id, p_video_ids: [workout.id] });
      programWorkoutAdded = true;
      return route.fulfill({ headers, json: null });
    }
    if (pathname === "/rest/v1/trainer_busy") {
      expect(route.request().method()).toBe("GET");
      const day = new URL(route.request().url()).searchParams.get("day")?.slice(4);
      return calendarUnavailable
        ? route.fulfill({ headers, status: 503, json: { message: "Synthetic calendar failure" } })
        : route.fulfill({ headers, json: [{ day, time: "09:00", source: "personal" }] });
    }
    if (pathname === "/rest/v1/rpc/creator_live_video_count") return route.fulfill({ headers, json: 0 });
    return route.fulfill({ headers, json: [] });
  });
  await page.goto("/studio?section=live-studio&view=schedule");
  await expect(page.locator("html")).toHaveAttribute("data-hydrated", "true", { timeout: 45_000 });
  await expect(page.getByText("Could not verify trainer certifications.", { exact: false })).toBeVisible();
  await expect(page.getByRole("button", { name: "Upload workout", exact: true })).toHaveCount(0);
  await expect(page.getByRole("heading", { name: "Schedule a live class" })).toHaveCount(0);
  await page.getByRole("link", { name: "Manage existing classes" }).click();
  await expect(page.getByRole("heading", { name: "Your live classes" })).toBeVisible();
  await expect(page.getByText("No scheduled classes yet.")).toBeVisible();
  await page.goto("/studio?section=content-library&view=playlists");
  await expect(page.getByRole("heading", { name: "Your library (1)" })).toBeVisible();
  await expect(page.getByText("Synthetic strength workout", { exact: true })).toBeVisible();
  await expect(page.getByRole("heading", { name: "Upload a workout", exact: true })).toHaveCount(0);
  await expect(page.getByRole("button", { name: /Rename playlist/ })).toHaveCount(0);
  await page.goto("/studio?section=live-studio&view=schedule");
  const retryCredentials = page.getByRole("button", { name: "Retry certifications", exact: true });
  await expect(retryCredentials).toBeVisible();
  certificationsUnavailable = false;
  await retryCredentials.click();
  await expect(page.getByRole("heading", { name: "Schedule a live class" })).toBeVisible();
  await expect(page.getByText("We couldn’t check your credentials.")).toBeVisible();
  await expect(page.getByText("Current verified credentials are required to host.")).toHaveCount(0);
  await expect(page.getByPlaceholder("Class title")).toHaveCount(0);
  await page.getByRole("button", { name: "Retry credential check" }).click();
  await expect(page.getByText("Current verified credentials are required to host.")).toBeVisible();
  await expect(page.getByPlaceholder("Class title")).toHaveCount(0);
  expect(liveChecks).toBe(2);
  await page.reload();
  await expect(page.getByRole("textbox", { name: "Class title" })).toBeVisible();
  await expect(page.getByRole("combobox", { name: "Class category" })).toBeVisible();
  await expect(page.getByLabel("Class date and time")).toBeVisible();
  await expect(page.getByRole("button", { name: "Schedule class", exact: true })).toBeDisabled();
  const compact = page.getByRole("combobox", { name: "Go to section" });
  if (await compact.isVisible()) {
    await compact.focus();
    await compact.press("ArrowDown");
    await expect(compact).toHaveValue("Programs");
    await expect(compact).toBeFocused();
    await expect(page.getByRole("heading", { name: "Programs", level: 1 })).toBeVisible();
  }
  await page.goto("/studio?section=bookings-clients&view=calendar");
  const calendar = page.getByRole("region", { name: "Trainer availability calendar" });
  await expect(calendar.getByRole("alert")).toHaveText("Could not load trainer availability.");
  calendarUnavailable = false;
  await calendar.getByRole("button", { name: "Retry calendar" }).press("Enter");
  await expect(calendar.getByRole("button", { name: /Remove block/ })).toBeVisible();
  await calendar.getByText("Month grid", { exact: true }).press("Enter");
  const monthGrid = calendar.getByRole("region", { name: "Availability by day" });
  await monthGrid.focus();
  await expect(monthGrid).toBeFocused();
  await page.getByRole("button", { name: "Upload workout", exact: true }).press("Enter");
  await expect(page.getByRole("heading", { name: "Your library (1)" })).toBeVisible();
  await page.getByRole("button", { name: "Playlists", exact: true }).press("Enter");
  await expect(page).toHaveURL(/view=playlists/);
  await expect(page.getByRole("heading", { name: "Upload a workout", exact: true })).toHaveCount(0);
  await page.getByRole("button", { name: "Rename playlist Fixture Strength Series" }).press("Enter");
  const rename = page.getByRole("textbox", { name: "New name for Fixture Strength Series" });
  await expect(rename).toBeFocused();
  await rename.fill("Updated Strength Series");
  await page.getByRole("button", { name: "Save playlist name" }).press("Enter");
  await expect(page.getByRole("button", { name: "Rename playlist Updated Strength Series" })).toBeVisible();
  await expect(page.getByRole("heading", { name: "Your library (1)" })).toBeFocused();
  await page.goto("/studio?section=programs&view=legacy");
  const programPanel = page.getByRole("region", { name: "Ordered workout programs" });
  await expect(programPanel.getByRole("alert")).toContainText("Could not load your workout programs.");
  await expect(programPanel.getByText("No ordered workout programs yet.")).toHaveCount(0);
  programUnavailable = false;
  await programPanel.getByRole("button", { name: "Retry workout programs" }).press("Enter");
  await programPanel.getByLabel("Choose program").selectOption(program.id);
  await expect(programPanel.getByText("Could not load the workout order.", { exact: false })).toBeVisible();
  await expect(programPanel.getByRole("button", { name: "Add selected workouts" })).toHaveCount(0);
  orderUnavailable = false;
  await programPanel.getByRole("button", { name: "Retry workout order" }).press("Enter");
  await expect(programPanel.getByText("No workouts have been added.")).toBeVisible();
  await programPanel.getByText("Add approved workouts", { exact: true }).press("Enter");
  await programPanel.getByRole("checkbox", { name: workout.title }).check();
  await programPanel.getByRole("button", { name: "Add selected workouts" }).press("Enter");
  await expect(programPanel.getByText("Program workouts updated.")).toBeVisible();
  await expect(programPanel.getByRole("button", { name: `Remove ${workout.title}` })).toBeVisible();
  await page.goto("/studio?section=content-library&view=visibility");
  const retryLibrary = page.getByRole("button", { name: "Retry protected library" });
  await expect(retryLibrary).toBeVisible();
  await expect(page.getByText("No protected videos yet.", { exact: false })).toHaveCount(0);
  await expect(page.getByRole("combobox", { name: "Protected video" })).toHaveCount(0);
  protectedRead = "foreign";
  const rejected = page.waitForResponse((response) =>
    new URL(response.url()).searchParams.get("select") === "id,title,review_status,user_id" && response.ok(),
  );
  await retryLibrary.press("Enter");
  await rejected;
  await expect(retryLibrary).toBeEnabled();
  await expect(page.getByText("Foreign hidden workout")).toHaveCount(0);
  protectedRead = "empty";
  await retryLibrary.press("Enter");
  await expect(page.getByText("No protected videos yet.", { exact: false })).toBeVisible();
  await page.getByRole("link", { name: "Open workout uploads" }).press("Enter");
  await expect(page.getByRole("heading", { name: "Upload a workout", exact: true })).toBeVisible();
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(await page.evaluate(() => window.innerWidth));
});

test("Studio discussion desks recover from read failures without exposing stale actions", async ({ context, page }) => {
  test.setTimeout(120_000);
  const id = "a1980000-0000-4000-8000-000000000031";
  const video = "a1980000-0000-4000-8000-000000000032";
  const post = "a1980000-0000-4000-8000-000000000033";
  const expiry = Math.floor(Date.now() / 1000) + 3_600;
  const user = { id, aud: "authenticated", role: "authenticated", email: "synthetic@qa.invalid", app_metadata: {}, user_metadata: {} };
  const token = [
    Buffer.from(JSON.stringify({ alg: "HS256", typ: "JWT" })).toString("base64url"),
    Buffer.from(JSON.stringify({ sub: id, exp: expiry, role: "authenticated" })).toString("base64url"),
    "local-fixture",
  ].join(".");
  await context.addInitScript((session) => localStorage.setItem("sb-127-auth-token", JSON.stringify(session)), {
    access_token: token, refresh_token: "local-fixture", expires_at: expiry, user,
  });
  let workoutUnavailable = true;
  let moderationUnavailable = true;
  let unexpectedWrites = 0;
  await context.route("http://127.0.0.1:43179/**", (route) => {
    const url = new URL(route.request().url());
    const headers = { "access-control-allow-origin": "*" };
    if (url.pathname === "/auth/v1/user") return route.fulfill({ headers, json: user });
    if (url.pathname === "/rest/v1/profiles") return route.fulfill({ headers, json: { id, name: "Synthetic trainer", role: "trainer" } });
    if (url.pathname === "/rest/v1/rpc/trainer_is_eligible") return route.fulfill({ headers, json: true });
    if (url.pathname === "/rest/v1/trainer_videos" && url.searchParams.get("select") === "id") {
      expect(url.searchParams.get("user_id")).toBe(`eq.${id}`);
      return route.fulfill({ headers, json: [{ id: video }] });
    }
    if (url.pathname === "/rest/v1/workout_comments") {
      expect(url.searchParams.get("video_id")).toContain(video);
      return workoutUnavailable ? route.fulfill({ headers, status: 503, json: { message: "Synthetic workout read failure" } })
        : route.fulfill({ headers, json: [] });
    }
    if (url.pathname === "/rest/v1/posts" && url.searchParams.get("select") === "id") {
      expect(url.searchParams.get("author_id")).toBe(`eq.${id}`);
      return route.fulfill({ headers, json: [{ id: post }] });
    }
    if (url.pathname === "/rest/v1/creator_comment_holds") {
      return moderationUnavailable ? route.fulfill({ headers, status: 503, json: { message: "Synthetic moderation history failure" } })
        : route.fulfill({ headers, json: [] });
    }
    if (url.pathname === "/rest/v1/post_comments") {
      expect(url.searchParams.get("post_id")).toContain(post);
      return route.fulfill({ headers, json: [{ id: "synthetic-comment", author_name: "Fixture Member", text: "synthetic-message-".repeat(24) }] });
    }
    if (url.pathname.includes("moderate_") || url.pathname.includes("reply_creator_comment")) unexpectedWrites++;
    return route.fulfill({ headers, json: [] });
  });
  await page.goto("/studio?section=content-library&view=comments");
  const workout = page.getByRole("region", { name: "Workout discussion" });
  await expect(workout.getByRole("alert")).toContainText("Workout discussion unavailable.");
  await expect(workout.getByText("No comments to show.")).toHaveCount(0);
  workoutUnavailable = false;
  await workout.getByRole("button", { name: "Retry workout discussion" }).press("Enter");
  await expect(workout.getByText("No comments to show.")).toBeVisible();

  await page.goto("/studio?section=trybe-community&view=comments");
  const community = page.getByRole("region", { name: "Recent community comments" });
  await expect(community.getByRole("alert")).toContainText("Could not verify your community comments");
  await expect(community.getByText("Fixture Member")).toHaveCount(0);
  moderationUnavailable = false;
  await community.getByRole("button", { name: "Retry community comments" }).press("Enter");
  await expect(community.getByText("Fixture Member")).toBeVisible();
  await expect(community.getByRole("button", { name: "Hide comment" })).toBeHidden();
  await community.getByText("Comment actions", { exact: true }).press("Enter");
  await expect(community.getByRole("button", { name: "Hide comment" })).toBeEnabled();
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(await page.evaluate(() => window.innerWidth));
  expect(unexpectedWrites).toBe(0);
});

test("signed-in member sees private account navigation without Studio or Founder HQ access", async ({ context, page }) => {
  const id = "a1980000-0000-4000-8000-000000000021";
  const expiry = Math.floor(Date.now() / 1000) + 3_600;
  const user = { id, aud: "authenticated", role: "authenticated", email: "synthetic@qa.invalid", app_metadata: {}, user_metadata: {} };
  const token = [
    Buffer.from(JSON.stringify({ alg: "HS256", typ: "JWT" })).toString("base64url"),
    Buffer.from(JSON.stringify({ sub: id, exp: expiry, role: "authenticated" })).toString("base64url"),
    "local-fixture",
  ].join(".");
  await context.addInitScript((session) => localStorage.setItem("sb-127-auth-token", JSON.stringify(session)), {
    access_token: token, refresh_token: "local-fixture", expires_at: expiry, user,
  });
  const reads: string[] = [];
  let privateSessionsUnavailable = true;
  await context.route("http://127.0.0.1:43179/**", (route) => {
    const { pathname } = new URL(route.request().url());
    const headers = { "access-control-allow-origin": "*" };
    reads.push(pathname);
    if (pathname === "/auth/v1/user") return route.fulfill({ headers, json: user });
    if (pathname === "/rest/v1/profiles") return route.fulfill({ headers, json: { id, name: "Synthetic Member", role: "member" } });
    if (pathname === "/rest/v1/private_session_access") {
      expect(new URL(route.request().url()).searchParams.get("member_id")).toBe(`eq.${id}`);
      if (privateSessionsUnavailable)
        return route.fulfill({ headers, status: 503, json: { message: "Synthetic failure" } });
    }
    if (pathname === "/rest/v1/rpc/has_role") return route.fulfill({ headers, json: false });
    return route.fulfill({ headers, json: [] });
  });
  await page.goto("/account");
  await expect(page.getByRole("button", { name: "Sign out", exact: true })).toBeVisible();
  await expect(page.getByText("Jump to an account section", { exact: true })).toBeVisible();
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(await page.evaluate(() => window.innerWidth));
  await expect(page.getByText("Could not load private sessions and reschedule requests.")).toBeVisible();
  await expect(page.getByText("No confirmed sessions yet.")).toHaveCount(0);
  privateSessionsUnavailable = false;
  await page.getByRole("button", { name: "Retry private sessions" }).press("Enter");
  await expect(page.getByText("No confirmed sessions yet.")).toBeVisible();
  const studio = await context.newPage();
  const studioRoleRead = studio.waitForResponse((response) => {
    const url = new URL(response.url());
    return url.pathname === "/rest/v1/profiles" && url.searchParams.get("select") === "role" && response.ok();
  });
  await studio.goto("/studio?section=content-library&view=playlists", { waitUntil: "domcontentloaded" });
  await studioRoleRead;
  await expect(studio.getByText("Sign in with a trainer account", { exact: false })).toBeVisible();
  await expect(studio.getByRole("heading", { name: /Your library/ })).toHaveCount(0);
  const hq = await context.newPage();
  const adminRoleRead = hq.waitForResponse((response) =>
    new URL(response.url()).pathname === "/rest/v1/rpc/has_role" && response.ok(),
  );
  await hq.goto("/admin?section=reviews", { waitUntil: "domcontentloaded" });
  await adminRoleRead;
  await expect(hq.getByRole("heading", { name: "Admins only" })).toBeVisible();
  expect(reads).not.toContain("/rest/v1/trainer_videos");
  expect(reads).not.toContain("/rest/v1/certifications");
});

test("anonymous visitors cannot open founder tools", async ({ page }) => {
  await page.goto("/admin");
  await expect(
    page.getByRole("heading", { name: "Admins only" }),
  ).toBeVisible();
});

for (const [path, destination] of [
  ["/nutrition", "/on-demand"],
  ["/shop", "/trainers"],
]) {
  test(`paused route ${path} redirects on direct entry`, async ({ page }) => {
    await page.goto(path!);
    await expect(page).toHaveURL(new RegExp(`${destination}/?$`));
  });
}

test("only an exact recovery marker opens the password reset form", async ({
  page,
}) => {
  await page.goto("/account#notice=type=recovery");
  await expect(page.locator("html")).toHaveAttribute("data-hydrated", "true");
  await expect(
    page.getByRole("heading", { name: "Create your account" }),
  ).toBeVisible();
  await page.goto("/account?type=recovery");
  await expect(
    page.getByRole("heading", { name: "Set a new password" }),
  ).toBeVisible();
  await expect(page.getByRole("button", { name: "Update password" })).toBeDisabled();
});

test("a verified recovery callback enables only its own password update", async ({ context, page }) => {
  test.setTimeout(120_000);
  const user = {
    id: "a2180000-0000-4000-8000-000000000020",
    aud: "authenticated", role: "authenticated", email: "recovery@qa.invalid", app_metadata: {}, user_metadata: {},
  };
  const expires = Math.floor(Date.now() / 1000) + 3600;
  const accessToken = [
    Buffer.from(JSON.stringify({ alg: "HS256", typ: "JWT" })).toString("base64url"),
    Buffer.from(JSON.stringify({ sub: user.id, exp: expires, role: "authenticated" })).toString("base64url"),
    "local-fixture",
  ].join(".");
  let passwordUpdates = 0;
  await context.route("http://127.0.0.1:43179/**", route => {
    const url = new URL(route.request().url());
    const headers = { "access-control-allow-origin": "*" };
    if (url.pathname === "/auth/v1/user") {
      expect(route.request().headers()["authorization"]).toBe(`Bearer ${accessToken}`);
      if (route.request().method() === "PUT") passwordUpdates += 1;
      return route.fulfill({ headers, json: user });
    }
    if (url.pathname === "/auth/v1/logout") return route.fulfill({ headers, status: 204 });
    return route.fulfill({ headers, json: [] });
  });
  const callback = new URLSearchParams({
    type: "recovery", access_token: accessToken, refresh_token: "local-only-refresh", expires_in: "3600",
    token_type: "bearer",
  });
  await page.goto(`/account#${callback}`);
  const button = page.getByRole("button", { name: "Update password" });
  await expect(button).toBeEnabled();
  await page.getByLabel("New password", { exact: true }).fill("Local-fixture-only");
  await page.getByLabel("Confirm new password", { exact: true }).fill("Local-fixture-only");
  await button.click();
  await expect(page.getByRole("heading", { name: "Sign in", exact: true })).toBeVisible();
  expect(passwordUpdates).toBe(1);
});

test("member can save goals and manage private workout details after a lost response", async ({
  context,
  page,
}) => {
  test.setTimeout(120_000);
  const id = "10000000-0000-4000-8000-000000000001";
  const user = {
    id,
    aud: "authenticated",
    role: "authenticated",
    email: "member@qa.invalid",
    app_metadata: {},
    user_metadata: {},
  };
  const expires = Math.floor(Date.now() / 1000) + 3600;
  const accessToken = [
    Buffer.from(JSON.stringify({ alg: "HS256", typ: "JWT" })).toString(
      "base64url",
    ),
    Buffer.from(
      JSON.stringify({ sub: id, exp: expires, role: "authenticated" }),
    ).toString("base64url"),
    "local-fixture",
  ].join(".");
  await context.addInitScript(
    (session) => {
      localStorage.setItem("sb-127-auth-token", JSON.stringify(session));
    },
    {
      access_token: accessToken,
      refresh_token: "local-fixture",
      expires_at: expires,
      user,
    },
  );

  let goal = "";
  const workouts = new Map<
    string,
    {
      id: string;
      title: string;
      logged_at: string;
      activity_on: string | null;
      duration_minutes: number | null;
      intensity: string | null;
      notes: string;
    }
  >();
  const attemptedIds: string[] = [];
  const fitnessGoals = new Map<
    string,
    { id: string; title: string; completed: boolean; metrics: string[] }
  >();
  await context.route("http://127.0.0.1:43179/**", async (route) => {
    const headers = { "access-control-allow-origin": "*" };
    const { pathname } = new URL(route.request().url());
    const posting = route.request().method() === "POST";
    switch (pathname) {
      case "/auth/v1/user":
        return route.fulfill({ headers, json: user });
      case "/rest/v1/profiles":
        return route.fulfill({
          headers,
          json: { id, name: "Synthetic Member", role: "member" },
        });
      case "/rest/v1/member_personal_goals":
        if (posting) {
          goal = route.request().postDataJSON().goal;
          return route.fulfill({ headers, status: 201 });
        }
        return route.fulfill({ headers, json: goal ? [{ goal }] : [] });
      case "/rest/v1/member_progress_entries":
      case "/rest/v1/rpc/coaching_feedback_inbox":
        return route.fulfill({ headers, json: [] });
      case "/rest/v1/member_fitness_goals": {
        if (posting) {
          const entry = route.request().postDataJSON();
          fitnessGoals.set(entry.id, {
            id: entry.id,
            title: entry.title,
            completed: false,
            metrics: entry.metrics ?? [],
          });
          return route.fulfill({ headers, status: 201 });
        }
        if (route.request().method() === "PATCH") {
          const goalId = new URL(route.request().url()).searchParams
            .get("id")
            ?.slice(3);
          const row = goalId && fitnessGoals.get(goalId);
          if (!row) return route.fulfill({ headers, status: 404 });
          Object.assign(row, route.request().postDataJSON());
          return route.fulfill({ headers, json: { id: row.id } });
        }
        const rows = [...fitnessGoals.values()];
        return route.fulfill({ headers, json: rows });
      }
      case "/rest/v1/member_workout_log": {
        if (posting) {
          const entry = route.request().postDataJSON();
          attemptedIds.push(entry.id);
          if (!workouts.has(entry.id)) {
            workouts.set(entry.id, {
              ...entry,
              logged_at: new Date().toISOString(),
            });
          }
          if (attemptedIds.length === 1)
            return route.fulfill({
              headers,
              status: 400,
              json: { message: "Synthetic lost acknowledgement" },
            });
          return route.fulfill({ headers, status: 201 });
        }
        const method = route.request().method();
        if (method === "PATCH" || method === "DELETE") {
          const params = new URL(route.request().url()).searchParams;
          expect(params.get("user_id")).toBe(`eq.${id}`);
          const workoutId = params.get("id")?.slice(3);
          const row = workoutId && workouts.get(workoutId);
          if (!row) return route.fulfill({ headers, status: 404 });
          if (method === "PATCH")
            Object.assign(row, route.request().postDataJSON());
          else workouts.delete(row.id);
          return route.fulfill({ headers, json: { id: row.id } });
        }
        return route.fulfill({ headers, json: [...workouts.values()] });
      }
      case "/rest/v1/rpc/manual_workout_summary_for_account":
        expect(route.request().postDataJSON()).toEqual({ p_owner: id });
        return route.fulfill({
          headers,
          json: [{ week_workouts: workouts.size, month_workouts: workouts.size, lifetime_workouts: workouts.size }],
        });
      case "/rest/v1/rpc/export_my_fitness_data":
        expect(route.request().postDataJSON()).toEqual({ p_account: id });
        return route.fulfill({
          headers,
          json: { workout_log: [...workouts.values()] },
        });
      default:
        return route.fallback();
    }
  });

  await page.goto("/welcome");
  await page.locator('html[data-hydrated="true"]').waitFor({ timeout: 60_000 });
  await expect(
    page.getByRole("heading", { name: "Let's build your profile" }),
  ).toBeVisible();
  await expect(
    page.getByRole("button", { name: "Save profile" }),
  ).toBeEnabled();
  await page.getByRole("link", { name: "Skip for now" }).click();
  await expect(page).toHaveURL("/");
  await expect(page.getByRole("heading", {name:/Welcome back/})).toBeVisible();
  await page.goto("/account");
  await page.getByRole("link", { name: "Edit workout preferences" }).click();
  await expect(
    page.getByRole("heading", { name: "Let's build your profile" }),
  ).toBeVisible();
  await page.getByRole("link", { name: "Skip for now" }).click();
  await expect(page).toHaveURL("/");
  await expect(page.getByRole("heading", {name:/Welcome back/})).toBeVisible();
  await page.goto("/account");
  await expect(
    page.getByRole("heading", {
      name: "Private progress history",
      exact: true,
    }),
  ).toBeVisible();
  await expect(
    page.getByRole("heading", { name: "Coaching feedback", exact: true }),
  ).toBeVisible();
  await page.getByText("Jump to an account section", { exact: true }).press("Enter");
  await page.getByRole("link", { name: "Settings", exact: true }).press("Enter");
  await expect(page.locator("#account-settings")).toHaveAttribute("open", "");
  await expect(page.locator("#account-settings")).toBeFocused();
  await page.getByRole("link", { name: "Fitness goals", exact: true }).press("Enter");
  await expect(page.locator("#fitness-goals")).toBeFocused();
  await page.getByRole("button", { name: "Edit profile", exact: true }).press("Enter");
  await expect(page.getByRole("textbox", { name: "Name", exact: true })).toBeFocused();
  await page.getByRole("button", { name: "Cancel", exact: true }).press("Enter");
  await expect(page.getByRole("button", { name: "Edit profile", exact: true })).toBeFocused();
  const photoPicker = page.getByLabel("Upload photo", { exact: true });
  await photoPicker.focus();
  await expect(photoPicker).toBeFocused();
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(await page.evaluate(() => window.innerWidth));
  const fitnessGoal = page.getByRole("textbox", {
    name: "New goal",
    exact: true,
  });
  for (const title of ["Walk with family", "Build endurance"]) {
    await fitnessGoal.fill(title);
    await page.getByRole("button", { name: "Add goal", exact: true }).click();
    await expect(page.getByText(title, { exact: true })).toBeVisible();
  }
  await page.getByRole("button", { name: "Complete Walk with family" }).click();
  await expect(
    page
      .getByRole("region", { name: "Fitness goals", exact: true })
      .getByText("Completed", { exact: true }),
  ).toBeVisible();
  const goalInput = page.getByRole("textbox", { name: "My current goal" });
  await goalInput.fill("Build strength");
  await page.getByRole("button", { name: "Save goal" }).click();
  await expect(page.getByText("Goal saved", { exact: true })).toBeVisible();
  const workoutInput = page.getByRole("textbox", {
    name: "Workout description",
  });
  await workoutInput.fill("Walked after lunch");
  await page.getByLabel("Activity date").fill("1899-12-31");
  expect(
    await page
      .getByLabel("Activity date")
      .evaluate((element: HTMLInputElement) => element.validity.rangeUnderflow),
  ).toBe(true);
  await page.getByLabel("Activity date").fill("2026-12-01");
  await page.getByLabel("Duration (minutes)").fill("25");
  await page.getByLabel("Intensity").selectOption("moderate");
  await page.getByLabel("Private notes").fill("Synthetic private note");
  const log = page.getByRole("button", { name: "Log workout" });
  await log.click();
  await expect(
    page.getByText("Could not save your workout. Try again."),
  ).toBeVisible();
  await log.click();
  await expect(page.getByText("Walked after lunch")).toBeVisible();
  expect(attemptedIds).toHaveLength(2);
  expect(attemptedIds[0]).toBe(attemptedIds[1]);
  await page.reload();
  await expect(goalInput).toHaveValue("Build strength");
  await expect(page.getByText("Walked after lunch")).toHaveCount(1);
  await page
    .getByRole("button", { name: "Edit workout Walked after lunch" })
    .click();
  await expect(workoutInput).toBeFocused();
  await expect(page.getByLabel("Activity date")).toHaveValue("2026-12-01");
  await expect(page.getByLabel("Duration (minutes)")).toHaveValue("25");
  await expect(page.getByLabel("Intensity")).toHaveValue("moderate");
  await expect(page.getByLabel("Private notes")).toHaveValue(
    "Synthetic private note",
  );
  await page.getByLabel("Duration (minutes)").fill("30");
  await page.getByRole("button", { name: "Save workout changes" }).click();
  await expect(
    page.getByText(/Walked after lunch.*30 min.*moderate/),
  ).toBeVisible();

  const download = page.waitForEvent("download");
  await page.getByRole("button", { name: "Download fitness data" }).click();
  const stream = await (await download).createReadStream();
  const chunks: Buffer[] = [];
  for await (const chunk of stream) chunks.push(chunk);
  expect(JSON.parse(Buffer.concat(chunks).toString())).toMatchObject({
    workout_log: [
      {
        title: "Walked after lunch",
        activity_on: "2026-12-01",
        duration_minutes: 30,
        intensity: "moderate",
        notes: "Synthetic private note",
      },
    ],
  });

  page.once("dialog", (dialog) => dialog.accept());
  await page
    .getByRole("button", { name: "Delete workout Walked after lunch" })
    .click();
  await expect(page.getByText("No private workouts logged yet.")).toBeVisible();
  expect(workouts.size).toBe(0);
});

test("workout discovery retries catalog errors and clears search and focus together", async ({ page }) => {
  let unavailable = true;
  await page.route("http://127.0.0.1:43179/rest/v1/public_workout_catalog?*", async (route) => {
    await route.fulfill({
      status: unavailable ? 400 : 200,
      json: unavailable ? { message: "Synthetic failure" } : [],
      headers: { "access-control-allow-origin": "*" },
    });
  });

  await page.goto("/on-demand");
  const catalogError = page.getByText("Approved workouts are unavailable right now.");
  await expect(catalogError).toBeVisible();
  unavailable = false;
  await page.getByRole("button", { name: "Retry workouts" }).click();
  await expect(catalogError).toBeHidden();

  const search = page.getByRole("searchbox", { name: "Search workouts" });
  await search.fill("synthetic search");
  await page.getByText("Goals, life stages & accessibility", { exact: true }).first().click();
  const strength = page.getByRole("checkbox", { name: "Strength training", exact: true }).first();
  await strength.check();
  await page.getByRole("button", { name: "Clear workout filters" }).click();
  await expect(search).toHaveValue("");
  await expect(strength).not.toBeChecked();
});

test("linked workouts provide retry and a privacy-safe unavailable state", async ({ page }) => {
  const id = "93f80000-0000-4000-8000-000000000018";
  let failed = true;
  await page.route("http://127.0.0.1:43179/rest/v1/public_workout_catalog?*", (route) => {
    const url = new URL(route.request().url());
    const headers = { "access-control-allow-origin": "*" };
    if (!url.searchParams.has("id")) return route.fulfill({ json: [], headers });
    expect(url.searchParams.get("id")).toBe(`eq.${id}`);
    expect(url.searchParams.get("review_status")).toBe("eq.approved");
    return failed
      ? route.fulfill({ status: 503, json: { message: "Synthetic failure" }, headers })
      : route.fulfill({ json: null, headers });
  });
  await page.goto(`/on-demand?v=${id}`);
  await expect(page.getByText("Could not load the linked workout.")).toBeVisible();
  failed = false;
  const retry = page.getByRole("button", { name: "Retry linked workout" });
  await retry.press("Enter");
  await expect(page.getByText("This workout isn’t available in the public library.")).toBeVisible();
  await expect(page.getByRole("alert").filter({ hasText: "Could not load the linked workout." })).toHaveCount(0);
  await expect(page.locator("video")).toHaveCount(0);
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(await page.evaluate(() => window.innerWidth));
});

test("live discovery resets search and local date together", async ({ page }) => {
  await page.goto("/live");
  await expect(page.locator("html")).toHaveAttribute("data-hydrated", "true");
  const search = page.getByRole("searchbox", { name: "Search live classes" });
  const date = page.getByLabel("Class date");
  await search.fill("Synthetic trainer");
  await date.fill("2026-12-07");
  await page.getByRole("button", { name: "Clear live class filters" }).click();
  await expect(search).toHaveValue("");
  await expect(date).toHaveValue("");
});

test("live directory recovers from failed verification and keeps paid access scoped to the member", async ({
  context, page,
}) => {
  test.setTimeout(120_000);
  const owner = "93f80000-0000-4000-8000-000000000001";
  const trainer = "93f80000-0000-4000-8000-000000000002";
  const paid = "93f80000-0000-4000-8000-000000000003";
  const full = "93f80000-0000-4000-8000-000000000004";
  const expires = Math.floor(Date.now() / 1000) + 3600;
  const user = { id: owner, aud: "authenticated", role: "authenticated", email: "member@qa.invalid", app_metadata: {}, user_metadata: {} };
  const token = [
    Buffer.from(JSON.stringify({ alg: "HS256", typ: "JWT" })).toString("base64url"),
    Buffer.from(JSON.stringify({ sub: owner, exp: expires, role: "authenticated" })).toString("base64url"),
    "local-fixture",
  ].join(".");
  await context.addInitScript((session) => localStorage.setItem("sb-127-auth-token", JSON.stringify(session)), {
    access_token: token, refresh_token: "local-fixture", expires_at: expires, user,
  });
  const classes = [paid, full].map((id, i) => ({
    id, title: i === 0 ? "Already booked class" : "Unavailable class",
    trainer_id: trainer, trainer_name: "Fixture trainer", status: "scheduled", session_type: "scheduled",
    price_cents: 500, starts_at: new Date(Date.now() + 3_600_000).toISOString(), minutes: 30,
    category: "Strength", level: "Beginner", description: "Synthetic class", discovery_tags: [],
    equipment_notes: "", modification_notes: "",
  }));
  let eligibilityUnavailable = true;
  let accessUnavailable = true;
  await context.route("http://127.0.0.1:43179/**", (route) => {
    const url = new URL(route.request().url());
    const headers = { "access-control-allow-origin": "*" };
    if (url.pathname === "/auth/v1/user") return route.fulfill({ json: user, headers });
    if (url.pathname === "/rest/v1/profiles") return route.fulfill({ json: { id: owner, name: "Fixture member", role: "member" }, headers });
    if (url.pathname === "/rest/v1/rpc/search_live_directory") return route.fulfill({ json: classes, headers });
    if (url.pathname === "/rest/v1/rpc/trainer_is_eligible") return eligibilityUnavailable
      ? route.fulfill({ status: 503, json: { message: "Synthetic eligibility error" }, headers })
      : route.fulfill({ json: true, headers });
    if (url.pathname === "/rest/v1/rpc/is_creator_subscriber") return route.fulfill({ json: false, headers });
    if (url.pathname === "/rest/v1/rpc/live_capacity_status") return route.fulfill({
      json: classes.map(({ id }) => ({ session_id: id, capacity: 1, full: true })), headers,
    });
    if (url.pathname === "/rest/v1/live_room_access") {
      expect(url.searchParams.get("user_id")).toBe(`eq.${owner}`);
      return accessUnavailable
        ? route.fulfill({ status: 503, json: { message: "Synthetic access error" }, headers })
        : route.fulfill({ json: [{ session_id: paid }], headers });
    }
    return route.fulfill({ json: [], headers });
  });
  await page.goto("/live");
  await expect(page.locator("html")).toHaveAttribute("data-hydrated", "true", { timeout: 45_000 });
  await expect(page.getByText("Live classes unavailable.", { exact: true })).toBeVisible();
  await expect(page.getByText("No live classes match these filters.")).toHaveCount(0);
  eligibilityUnavailable = false;
  await page.getByRole("button", { name: "Retry classes" }).press("Enter");
  await expect(page.getByRole("link", { name: "Already booked class" })).toBeVisible();
  await expect(page.getByText("Could not check your existing room access.")).toBeVisible();
  for (const button of await page.getByRole("button", { name: "Book class · $5" }).all()) {
    await expect(button).toBeDisabled();
  }
  accessUnavailable = false;
  await page.getByRole("button", { name: "Retry room access" }).click();
  await expect(page.getByRole("button", { name: "Join paid room" })).toBeEnabled();
  await expect(page.getByRole("button", { name: "Book class · $5" })).toBeDisabled();
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(await page.evaluate(() => window.innerWidth));
});

test("shared transitions respect reduced motion", async ({ page }) => {
  await page.emulateMedia({ reducedMotion: "reduce" });
  await page.goto("/on-demand");
  const duration = await page.evaluate(() => {
    const element = document.createElement("button");
    element.className = "btn";
    document.body.append(element);
    const duration = window.getComputedStyle(element).transitionDuration;
    element.remove();
    return duration;
  });
  expect(duration).toBe("0.001s");
});

test("keyboard users can bypass navigation and dismiss the mobile menu", async ({ page }) => {
  await page.goto("/on-demand");
  await expect(page.locator("html")).toHaveAttribute("data-hydrated", "true");
  await page.keyboard.press("Tab");
  const skip = page.getByRole("link", { name: "Skip to main content" });
  await expect(skip).toBeFocused();
  await page.keyboard.press("Enter");
  await expect(page.getByRole("main")).toBeFocused();

  const menu = page.getByRole("button", { name: "Menu", exact: true });
  if (await menu.isVisible()) {
    await menu.focus();
    await page.keyboard.press("Enter");
    await expect(menu).toHaveAttribute("aria-expanded", "true");
    await page.keyboard.press("Tab");
    await expect(page.getByRole("navigation", { name: "Main navigation" }).getByRole("link", { name: "Become a Trainer" })).toBeFocused();
    await page.keyboard.press("Escape");
    await expect(menu).toBeFocused();
    await expect(menu).toHaveAttribute("aria-expanded", "false");
    await page.keyboard.press("Enter");
    const navigation = page.getByRole("navigation", { name: "Main navigation" });
    await expect(navigation.getByRole("link", { name: "Home", exact: true })).not.toHaveAttribute("aria-current", "page");
    await navigation.getByRole("link", { name: "Live Classes" }).focus();
    await page.keyboard.press("Enter");
    await expect(page).toHaveURL("/live");
    await expect(page.getByRole("main")).toBeFocused();
    await expect(menu).toHaveAttribute("aria-expanded", "false");
  } else {
    const navigation = page.getByRole("navigation", { name: "Main navigation" });
    await navigation.getByRole("link", { name: "Live Classes" }).press("Enter");
    await expect(page).toHaveURL("/live");
    await expect(page.getByRole("main")).toBeFocused();
  }
});

test("tablet navigation makes sign-in reachable without a clipped desktop menu", async ({ page }) => {
  await page.setViewportSize({ width: 1024, height: 900 });
  await page.goto("/on-demand");
  await expect(page.locator("html")).toHaveAttribute("data-hydrated", "true");
  const menu = page.getByRole("button", { name: "Menu", exact: true });
  await menu.press("Enter");
  const nav = page.getByRole("navigation", { name: "Main navigation" });
  await expect(nav.getByRole("link", { name: "Sign in", exact: true })).toBeVisible();
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(1024);
  await nav.getByRole("link", { name: "Sign in", exact: true }).press("Enter");
  await expect(page).toHaveURL("/account");
  await expect(page.getByRole("main")).toBeFocused();
});

test("compact discovery quick filters are keyboard-operable and reset without horizontal overflow",async({page})=>{
 const paths=[
  {path:"/on-demand",group:"Quick workout filters",choice:"15 min or less",reset:"Clear workout filters",defaultChoice:"Any length"},
  {path:"/live",group:"Quick live filters",choice:"Live now",reset:"Clear live class filters",defaultChoice:"All classes"},
  {path:"/programs",group:"Quick program filters",choice:"Free",reset:"Clear program filters",defaultChoice:"All programs"},
  {path:"/trainers",group:"Quick trainer filters",choice:"Coaching",reset:"Clear all filters",defaultChoice:"All services"},
 ];
 for(const row of paths){
  await page.goto(row.path);
  await expect(page.locator("html")).toHaveAttribute("data-hydrated","true");
  const group=page.getByRole("group",{name:row.group});
  await expect(group).toBeVisible();
  expect(await group.getByRole("button").count()).toBeLessThanOrEqual(4);
  const chosen=group.getByRole("button",{name:row.choice,exact:true});
  await chosen.focus();
  await page.keyboard.press("Enter");
  await expect(chosen).toHaveAttribute("aria-pressed","true");
  const reset=page.getByRole("button",{name:row.reset,exact:true}).first();
  await reset.click();
  await expect(group.getByRole("button",{name:row.defaultChoice,exact:true})).toHaveAttribute("aria-pressed","true");
  if (row.path === "/on-demand") {
    const filters = page.getByRole("region", { name: "Workout library focus filters" });
    await filters.getByText("Goals, life stages & accessibility", { exact: true }).click();
    const panel = filters.getByRole("region", { name: "Focus filter choices" });
    await panel.focus();
    await expect(panel).toBeFocused();
    const bounds = await panel.boundingBox();
    expect(bounds?.height).toBeLessThanOrEqual((await page.evaluate(() => innerHeight)) * 0.55 + 1);
    const core = panel.getByLabel("Core strength", { exact: true });
    await core.check();
    await expect(core).toBeChecked();
    await filters.getByRole("button", { name: "Clear focus filters" }).click();
    await expect(core).not.toBeChecked();
  }
  expect(await page.evaluate(()=>document.documentElement.scrollWidth)).toBeLessThanOrEqual(await page.evaluate(()=>window.innerWidth));
 }
});

test("removing the final discovery filter with a keyboard restores focus",async({page})=>{
 const paths=[
  {path:"/on-demand",quick:"Quick workout filters",choice:"15 min or less",active:"Active workout filters"},
  {path:"/live",quick:"Quick live filters",choice:"Live now",active:"Active live class filters"},
  {path:"/trainers",quick:"Quick trainer filters",choice:"Coaching",active:"Active trainer filters"},
 ];
 for(const row of paths){
  await page.goto(row.path);
  await expect(page.locator("html")).toHaveAttribute("data-hydrated","true");
  const quick=page.getByRole("group",{name:row.quick}).getByRole("button",{name:row.choice,exact:true});
  await quick.focus();
  await page.keyboard.press("Enter");
  const active=page.getByRole("group",{name:row.active});
  const remove=active.getByRole("button",{name:/^Remove .* filter$/});
  await expect(remove).toHaveCount(1);
  await remove.focus();
  await page.keyboard.press("Enter");
  await expect(active).toHaveCount(0);
  await expect(page.getByRole("main")).toBeFocused();
  await expect(quick).toHaveAttribute("aria-pressed","false");
 }
});

test("program discovery validates combined price limits, format and opt-in preference reset", async ({page})=>{
 await page.goto("/programs");
 await expect(page.locator("html")).toHaveAttribute("data-hydrated","true");
 const directory=page.getByRole("region",{name:"Program discovery directory"});
 await expect(directory).toBeVisible();
 await directory.getByText("More program filters",{exact:true}).click();
 await directory.getByLabel("Minimum price (USD)").fill("30");
 await directory.getByLabel("Maximum price (USD)").fill("10");
 await expect(directory.getByRole("alert").filter({hasText:"Choose a valid price range."})).toBeVisible();
 await directory.getByLabel("Maximum price (USD)").fill("40");
 await expect(directory.getByText("Choose a valid price range.")).toHaveCount(0);
 await directory.getByLabel("Program duration").selectOption("4");
 await directory.getByText("Optional recommendations",{exact:true}).click();
 await directory.getByLabel("Rank programs by preferences I choose here").check();
 await directory.getByLabel("Preferred fitness focus").selectOption("strength");
 await directory.getByRole("button",{name:"Clear program filters"}).click();
 await expect(directory.getByLabel("Minimum price (USD)")).toHaveValue("");
 await expect(directory.getByLabel("Maximum price (USD)")).toHaveValue("");
 await expect(directory.getByLabel("Program duration")).toHaveValue("52");
 await expect(directory.getByLabel("Rank programs by preferences I choose here")).not.toBeChecked();
 expect(await page.evaluate(()=>document.documentElement.scrollWidth)).toBeLessThanOrEqual(await page.evaluate(()=>window.innerWidth));
});
test("public workout library and Trybe navigation expose their current selection",async({page})=>{
 await page.goto("/on-demand");
 await expect(page.locator("html")).toHaveAttribute("data-hydrated","true");
 const library=page.getByRole("navigation",{name:"Browse workout library"});
 await expect(library.getByRole("button",{name:"Library",exact:true})).toHaveAttribute("aria-pressed","true");
 await library.getByRole("button",{name:"Programs",exact:true}).click();
 await expect(library.getByRole("button",{name:"Programs",exact:true})).toHaveAttribute("aria-pressed","true");
 await library.getByRole("button",{name:"Library",exact:true}).click();
 await expect(library.getByRole("button",{name:"Library",exact:true})).toHaveAttribute("aria-pressed","true");
 await page.goto("/trybes");
 await expect(page.locator("html")).toHaveAttribute("data-hydrated","true");
 const feeds=page.getByRole("navigation",{name:"Community feeds"});
 await expect(feeds.getByRole("link",{name:"Joined Trybes"})).toHaveAttribute("aria-current","page");
 await feeds.getByRole("link",{name:"Public discovery"}).click();
 await expect(feeds.getByRole("link",{name:"Public discovery"})).toHaveAttribute("aria-current","page");
 await expect(page.getByRole("region",{name:"Trybe feed"})).toBeVisible();
 expect(await page.evaluate(()=>document.documentElement.scrollWidth)).toBeLessThanOrEqual(await page.evaluate(()=>window.innerWidth));
});


test("workout discovery temporary filters narrow real fixture results and reset independently",async({page})=>{
 const trainer="a1990000-0000-4000-8000-000000000001";
 const workouts=[
 {id:"a1990000-0000-4000-8000-000000000010",title:"Fixture gentle Pilates",category:"Pilates",level:"Beginner",equipment:"No equipment",required_equipment:[],optional_equipment:[],minutes:15},
 {id:"a1990000-0000-4000-8000-000000000011",title:"Fixture strength workout",category:"Strength",level:"Advanced",equipment:"Dumbbells",required_equipment:["Dumbbells"],optional_equipment:[],minutes:30},
 ].map(row=>({...row,user_id:trainer,path:"fixture.mp4",description:"Synthetic approved workout",breaks:[],break_seconds:30,pregnancy_safe:false,access_scope:"public",playlist:"",spotify_url:null,discovery_tags:[],intensity:"",modification_notes:""}));
 await page.route("http://127.0.0.1:43179/rest/v1/public_workout_catalog?*",route=>route.fulfill({json:workouts,headers:{"access-control-allow-origin":"*"}}));
 await page.goto("/on-demand");
 await expect(page.locator("html")).toHaveAttribute("data-hydrated","true");
 const pilates=page.getByRole("button",{name:"Play Fixture gentle Pilates"});
 const strength=page.getByRole("button",{name:"Play Fixture strength workout"});
 await expect(pilates).toBeVisible();await expect(strength).toBeVisible();
 await page.getByText("More workout filters",{exact:true}).click();
 await page.getByRole("combobox",{name:"Level",exact:true}).click();
 await page.getByRole("option",{name:"Beginner",exact:true}).click();
 await expect(pilates).toBeVisible();await expect(strength).toHaveCount(0);
 await page.getByRole("button",{name:"Clear workout filters",exact:true}).click();
 await expect(strength).toBeVisible();
});

test("Trybe loaded-feed filters are local, clearable and reset when changing audience feed",async({page})=>{
 await page.goto("/trybes");
 await expect(page.locator("html")).toHaveAttribute("data-hydrated","true");
 const feeds=page.getByRole("navigation",{name:"Community feeds"});
 await feeds.getByRole("link",{name:"Public discovery"}).click();
 const filter=page.getByRole("region",{name:"Filter loaded Trybe posts"});
 await expect(filter).toBeVisible();
 const input=filter.getByRole("searchbox",{name:"Search loaded posts"});
 await input.fill("fixture no matching posts 98765");
 await expect(filter.getByRole("status")).toHaveText("0 matching loaded posts.");
 await filter.getByRole("button",{name:"Clear post filters"}).click();
 await expect(input).toHaveValue("");
 await input.fill("another private local query");
 await feeds.getByRole("link",{name:"Joined Trybes"}).click();
 await expect(input).toHaveValue("");
 expect(await page.evaluate(()=>document.documentElement.scrollWidth)).toBeLessThanOrEqual(await page.evaluate(()=>window.innerWidth));
});

test("Trybe membership retries preserve the signed-in audience and locked controls", async ({ context, page }) => {
  test.setTimeout(120_000);
  const duplicateKeys: string[] = [];
  page.on("console", (message) => {
    if (message.type() === "error" && message.text().includes("two children with the same key")) {
      duplicateKeys.push(message.text());
    }
  });
  const id = "93f80000-0000-4000-8000-000000000022";
  const expiry = Math.floor(Date.now() / 1000) + 3_600;
  const user = { id, aud: "authenticated", role: "authenticated", email: "member@qa.invalid", app_metadata: {}, user_metadata: {} };
  const token = [
    Buffer.from(JSON.stringify({ alg: "HS256", typ: "JWT" })).toString("base64url"),
    Buffer.from(JSON.stringify({ sub: id, exp: expiry, role: "authenticated" })).toString("base64url"),
    "local-fixture",
  ].join(".");
  await context.addInitScript((session) => localStorage.setItem("sb-127-auth-token", JSON.stringify(session)), {
    access_token: token, refresh_token: "local-fixture", expires_at: expiry, user,
  });
  let unavailable = true;
  let attempts = 0;
  const group = "qa-private-fixture";
  await context.route("http://127.0.0.1:43179/**", (route) => {
    const url = new URL(route.request().url());
    const headers = { "access-control-allow-origin": "*" };
    if (url.pathname === "/auth/v1/user") return route.fulfill({ headers, json: user });
    if (url.pathname === "/rest/v1/profiles") return route.fulfill({ headers, json: { id, name: "Fixture member", role: "member" } });
    if (url.pathname === "/rest/v1/trybe_memberships") {
      expect(url.searchParams.get("user_id")).toBe(`eq.${id}`);
      attempts += 1;
      return unavailable
        ? route.fulfill({ status: 503, headers, json: { message: "Synthetic membership failure" } })
        : route.fulfill({ headers, json: [] });
    }
    if (url.pathname === "/rest/v1/rpc/read_trybe_feed") {
      const args = route.request().postDataJSON();
      if (args.p_feed === group && args.p_owner === id) return route.fulfill({ headers, json: [] });
    }
    return route.fulfill({ headers, json: [] });
  });
  await page.goto(`/trybes?t=${group}`);
  await expect(page.locator("html")).toHaveAttribute("data-hydrated", "true", { timeout: 45_000 });
  await expect(page.getByText("Could not check your Trybe memberships.")).toBeVisible();
  await expect(page.getByRole("button", { name: "Report this Trybe" })).toHaveCount(0);
  unavailable = false;
  await page.getByRole("button", { name: "Retry memberships" }).press("Enter");
  await expect(page.getByText("Could not check your Trybe memberships.")).toHaveCount(0);
  expect(attempts).toBeGreaterThan(1);
  await expect(page.getByRole("button", { name: "Report this Trybe" })).toHaveCount(0);
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(await page.evaluate(() => window.innerWidth));
  expect(duplicateKeys).toEqual([]);
});

test("friend conversation retries the scoped read and wraps long messages", async ({ context, page }) => {
  const id = "93f80000-0000-4000-8000-000000000026";
  const friend = "93f80000-0000-4000-8000-000000000027";
  const expiry = Math.floor(Date.now() / 1000) + 3_600;
  const user = { id, aud: "authenticated", role: "authenticated", email: "member@qa.invalid", app_metadata: {}, user_metadata: {} };
  const token = [
    Buffer.from(JSON.stringify({ alg: "HS256", typ: "JWT" })).toString("base64url"),
    Buffer.from(JSON.stringify({ sub: id, exp: expiry, role: "authenticated" })).toString("base64url"),
    "local-fixture",
  ].join(".");
  await context.addInitScript((session) => localStorage.setItem("sb-127-auth-token", JSON.stringify(session)), {
    access_token: token, refresh_token: "local-fixture", expires_at: expiry, user,
  });
  let unavailable = true;
  let friendsUnavailable = true;
  let requestsUnavailable = true;
  let threadReads = 0;
  let sends = 0;
  let releaseFirstSend!: () => void;
  const firstSendResponse = new Promise<void>((resolve) => { releaseFirstSend = resolve; });
  const text = "synthetic-long-message-".repeat(20);
  await context.route("http://127.0.0.1:43179/**", async (route) => {
    const url = new URL(route.request().url());
    const headers = { "access-control-allow-origin": "*" };
    if (url.pathname === "/auth/v1/user") return route.fulfill({ headers, json: user });
    if (url.pathname === "/rest/v1/profiles") return route.fulfill({ headers, json: { id, name: "Fixture member", role: "member" } });
    if (url.pathname === "/rest/v1/friendships") {
      expect(url.searchParams.get("user_id")).toBe(`eq.${id}`);
      return friendsUnavailable
        ? route.fulfill({ headers, status: 503, json: { message: "Synthetic friendship failure" } })
        : route.fulfill({ headers, json: [{ friend_id: friend, friend_name: "Fixture Friend", partner: false }] });
    }
    if (url.pathname === "/rest/v1/friend_requests" && requestsUnavailable) {
      return route.fulfill({ headers, status: 503, json: { message: "Synthetic requests failure" } });
    }
    if (url.pathname === "/rest/v1/messages" && route.request().method() === "POST") {
      expect(route.request().postDataJSON()).toMatchObject({ sender_id: id, recipient_id: friend, text: "Synthetic draft" });
      sends++;
      if (sends === 1) {
        await firstSendResponse;
        return route.fulfill({ status: 503, headers, json: { message: "Synthetic send failure" } });
      }
      return route.fulfill({ status: 201, headers, json: [] });
    }
    if (url.pathname === "/rest/v1/messages" && url.searchParams.get("or")?.includes(friend)) {
      expect(url.searchParams.get("or")).toContain(id);
      expect(route.request().method()).toBe("GET");
      threadReads++;
      return unavailable
        ? route.fulfill({ status: 503, headers, json: { message: "Synthetic conversation failure" } })
        : route.fulfill({ headers, json: [{ id: "friend-retry-fixture", sender_id: friend, recipient_id: id, sender_name: "Fixture Friend", text, created_at: "2026-12-05T12:00:00Z" }] });
    }
    return route.fulfill({ headers, json: [] });
  });
  await page.goto("/trybes");
  await expect(page.getByText("Could not load your friends.")).toBeVisible();
  await expect(page.getByText("Could not load friend requests.")).toBeVisible();
  await expect(page.getByText("No pending requests.")).toHaveCount(0);
  friendsUnavailable = false;
  requestsUnavailable = false;
  await page.getByRole("button", { name: "Retry friends", exact: true }).press("Enter");
  await page.getByRole("button", { name: "Retry friend requests", exact: true }).press("Enter");
  await expect(page.getByText("No pending requests.")).toBeVisible();
  const contact = page.getByRole("button", { name: "Fixture Friend", exact: true });
  await contact.press("Enter");
  await expect(contact).toHaveAttribute("aria-pressed", "true");
  const thread = page.getByRole("region", { name: "Friend conversation" });
  await expect(thread.getByRole("alert")).toContainText("Could not load this conversation.");
  await expect(thread.getByText("Start your conversation", { exact: false })).toHaveCount(0);
  unavailable = false;
  await thread.getByRole("button", { name: "Retry conversation" }).press("Enter");
  await expect(thread.getByText(text, { exact: false })).toBeVisible();
  expect(threadReads).toBeGreaterThanOrEqual(2);
  const draft = page.getByRole("textbox", { name: "Private message" });
  await draft.fill("Synthetic draft");
  await draft.press("Enter");
  await expect(page.getByRole("button", { name: "Sending message" })).toBeDisabled();
  await draft.press("Enter");
  try {
    await expect.poll(() => sends).toBe(1);
  } finally {
    releaseFirstSend();
  }
  await expect(page.getByText("Could not send the message. Check your permissions and try again.")).toBeVisible();
  await expect(draft).toHaveValue("Synthetic draft");
  await draft.press("Enter");
  await expect(draft).toHaveValue("");
  expect(sends).toBe(2);
  expect(await thread.evaluate((element) => element.scrollWidth)).toBeLessThanOrEqual(await thread.evaluate((element) => element.clientWidth));
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(await page.evaluate(() => window.innerWidth));
});

test("eligible drop-ins disclose live sponsorship before reservation and checkout", async ({ page }) => {
  const trainer = "a1990000-0000-4000-8000-000000000001";
  const rows = ["scheduled", "subscriber"].map((session_type, index) => ({
    id: `a1990000-0000-4000-8000-00000000000${index + 2}`,
    trainer_id: trainer,
    trainer_name: "Synthetic Trainer",
    title: index === 0 ? "Synthetic drop-in" : "Synthetic subscriber class",
    starts_at: new Date(Date.now() + 3_600_000).toISOString(),
    status: "scheduled",
    session_type,
    category: "Strength",
    level: "All levels",
    minutes: 30,
    description: "Synthetic class",
    discovery_tags: [],
    equipment_notes: "",
    modification_notes: "",
  }));
  const headers = { "access-control-allow-origin": "*" };
  await page.route("http://127.0.0.1:43179/rest/v1/rpc/search_live_directory", (route) =>
    route.fulfill({ json: rows, headers }),
  );
  await page.route("http://127.0.0.1:43179/rest/v1/rpc/trainer_is_eligible", (route) =>
    route.fulfill({ json: true, headers }),
  );
  await page.route("http://127.0.0.1:43179/rest/v1/rpc/is_creator_subscriber", (route) =>
    route.fulfill({ json: false, headers }),
  );
  await page.goto("/live");
  const disclosure = "Eligible drop-ins may show sponsored content during trainer-led water breaks.";
  await expect(page.getByRole("button", { name: "Reserve Synthetic drop-in" })).toHaveAccessibleDescription(disclosure);
  await expect(page.getByRole("button", { name: "Book class · $5" })).toHaveAccessibleDescription(disclosure);
  await expect(page.getByRole("button", { name: "Reserve Synthetic subscriber class" })).toBeVisible();
  await expect(page.getByRole("button", { name: "Reserve Synthetic subscriber class" })).toHaveAccessibleDescription("");
});

test("trainer discovery pages verified results and links only available services",async({page})=>{
 const trainers=Array.from({length:14},(_,i)=>({
  id:"a1990000-0000-4000-8000-"+String(i+1).padStart(12,"0"),name:"Synthetic trainer "+String(i+1).padStart(2,"0"),
  bio:"Fixture profile",specialties:["Strength"],qualifications:["CPR/AED"],rate:i===13?40:0,avatarUrl:null,website:null,instagram:null,
  services:i===13?["coaching","programs","workouts","live","community"]:["community"],focus_tags:[],
 }));
 await page.route("**/api/public/trainers",route=>route.fulfill({json:{trainers}}));
 let brokenReviews = true;
 await page.route("http://127.0.0.1:43179/rest/v1/rpc/read_trainer_reviews", route =>
   route.fulfill({ headers: { "access-control-allow-origin": "*" }, json: brokenReviews ? [] : {
     reviews: [], can_submit: false, has_more: false,
   } }),
 );
 await page.goto("/trainers");
 await expect(page.locator("html")).toHaveAttribute("data-hydrated","true");
 const paging=page.getByRole("navigation",{name:"Trainer directory pages"});
 await expect(paging.getByText("Page 1 of 2")).toBeVisible();
 await expect(page.getByRole("navigation",{name:"Available services from Synthetic trainer 01"}).getByRole("link",{name:"Programs"})).toHaveCount(0);
 await paging.getByRole("button",{name:"Next trainers"}).click();
 await expect(page.getByRole("heading",{name:"Trainer results"})).toBeFocused();
 const last=page.getByRole("navigation",{name:"Available services from Synthetic trainer 14"});
 await expect(last.getByRole("link",{name:"Workouts"})).toHaveAttribute("href",/\/on-demand\?trainer=/);
 await expect(last.getByRole("link",{name:"Programs"})).toHaveAttribute("href",/\/programs\?trainer=/);
 await expect(last.getByRole("link",{name:"Live classes"})).toHaveAttribute("href",/\/live\?trainer=/);
 await expect(last.getByRole("link",{name:"Trybe"})).toHaveAttribute("href",/\/trybes\?t=coach-/);
 await page.getByRole("group",{name:"Quick trainer filters"}).getByRole("button",{name:"Coaching"}).click();
 await expect(paging).toHaveCount(0);
 await expect(last).toBeVisible();
 await expect(page.getByRole("navigation",{name:"Available services from Synthetic trainer 01"})).toHaveCount(0);
 await expect(page.getByText("$40/coaching session",{exact:true})).toBeVisible();
 await page.getByRole("group",{name:"Quick trainer filters"}).getByRole("button",{name:"All services"}).click();
 await expect(paging.getByText("Page 1 of 2")).toBeVisible();
 await expect(page.getByRole("navigation",{name:"Available services from Synthetic trainer 01"})).toBeVisible();
 expect(await page.evaluate(()=>document.documentElement.scrollWidth)).toBeLessThanOrEqual(await page.evaluate(()=>window.innerWidth));
 const profile = page.getByRole("link", { name: "Synthetic trainer 01", exact: true });
 await expect(profile).toHaveCount(1);
 await profile.press("Enter");
 await expect(page.getByRole("heading", { name: "Synthetic trainer 01", exact: true })).toBeVisible();
 await expect(page.getByRole("link", { name: "Sign in to message this trainer" })).toHaveAttribute("href", "/account");
 await expect(page.getByRole("button", { name: "Message Trainer" })).toHaveCount(0);
 await expect(page.getByText("Could not load trainer reviews.")).toBeVisible();
 brokenReviews = false;
 await page.getByRole("button", { name: "Retry loading reviews" }).press("Enter");
 await expect(page.getByText("No verified reviews on this page.")).toBeVisible();
});


test("trainer directory recovers from malformed responses without displaying partial results", async ({page})=>{
 const trainer={id:"a1990000-0000-4000-8000-000000000001",name:"Recovery trainer",bio:"Fixture",specialties:["Strength"],qualifications:["CPR/AED"],rate:0,avatarUrl:null,website:null,instagram:null,services:["community"],focus_tags:[]};
 let attempts=0;
 await page.route("**/api/public/trainers",route=>route.fulfill({json:{trainers:++attempts===1?[trainer,{...trainer,id:"malformed",specialties:null}]:[trainer]}}));
 await page.goto("/trainers");
 await expect(page.locator("html")).toHaveAttribute("data-hydrated","true");
 await expect(page.getByRole("alert").filter({hasText:"Unable to load trainers"})).toBeVisible();
 await expect(page.getByRole("navigation",{name:"Available services from Recovery trainer"})).toHaveCount(0);
 await page.getByRole("button",{name:"Retry trainers"}).click();
 await expect(page.getByRole("navigation",{name:"Available services from Recovery trainer"})).toBeVisible();
 await expect(page.getByText("1 verified trainers match your filters.")).toBeVisible();
 await expect(page.getByText("Unable to load trainers right now.")).toHaveCount(0);
});

test("forced colors keep keyboard focus and selected discovery controls distinct", async ({ page }) => {
  await page.emulateMedia({ forcedColors: "active" });
  await page.goto("/programs");
  await expect(page.locator("html")).toHaveAttribute("data-hydrated", "true");
  const search = page.getByRole("searchbox", { name: "Search programs" });
  await search.focus();
  await expect(search).toBeFocused();
  expect(await search.evaluate((input) => getComputedStyle(input).outlineWidth)).toBe("2px");
  const free = page.getByRole("button", { name: "Free", exact: true });
  await free.click();
  await expect(free).toHaveAttribute("aria-pressed", "true");
  expect(await free.evaluate((button) => getComputedStyle(button).borderTopWidth)).toBe("2px");
  await page.goto("/");
  const headline = page.locator(".text-gradient").first();
  await expect(headline).toBeVisible();
  expect(await headline.evaluate((element) => getComputedStyle(element).backgroundImage)).toBe("none");
});

test("shared text, status colors, and field outlines meet contrast thresholds", async ({ page }) => {
  await page.goto("/programs");
  await expect(page.getByRole("searchbox", { name: "Search programs" })).toBeVisible();
  const ratios = await page.evaluate(() => {
    const canvas = document.createElement("canvas");
    canvas.width = canvas.height = 1;
    const drawing = canvas.getContext("2d");
    if (!drawing) throw new Error("Canvas unavailable");
    const styles = getComputedStyle(document.documentElement);
    const theme = (token: string) => styles.getPropertyValue(`--${token}`).trim();
    const luminance = () => {
      const rgb = drawing.getImageData(0, 0, 1, 1).data;
      return [0.2126, 0.7152, 0.0722].reduce((total, weight, channel) => {
        const srgb = rgb[channel]! / 255;
        const linear = srgb <= 0.04045 ? srgb / 12.92 : ((srgb + 0.055) / 1.055) ** 2.4;
        return total + weight * linear;
      }, 0);
    };
    const pairs = [
      ...(["background", "card", "secondary", "muted"] as const).flatMap((background) =>
        ["foreground", "muted-foreground", "primary", "accent", "destructive", "warning", "success"]
          .map((foreground) => ({ foreground, background, opacity: 1, minimum: 4.5 }))),
      ...([["accent", 1], ["destructive", 1], ["destructive", 0.9], ["destructive", 0.95]] as const)
        .map(([background, opacity]) => ({ background, foreground: `${background}-foreground`, opacity, minimum: 4.5 })),
      { background: "secondary", foreground: "input", opacity: 1, minimum: 3 },
      { background: "card", foreground: "input", opacity: 1, minimum: 3 },
      { background: "secondary", foreground: "ring", opacity: 1, minimum: 3 },
    ];
    return pairs.map((pair) => {
      drawing.globalAlpha = 1;
      drawing.fillStyle = theme("background");
      drawing.fillRect(0, 0, 1, 1);
      drawing.globalAlpha = pair.opacity;
      drawing.fillStyle = theme(pair.background);
      drawing.fillRect(0, 0, 1, 1);
      const background = luminance();
      drawing.globalAlpha = 1;
      drawing.fillStyle = theme(pair.foreground);
      drawing.fillRect(0, 0, 1, 1);
      const foreground = luminance();
      return { ...pair, ratio: (Math.max(background, foreground) + 0.05) / (Math.min(background, foreground) + 0.05) };
    });
  });
  for (const pair of ratios)
    expect(pair.ratio, `${pair.foreground} against ${pair.background}`).toBeGreaterThanOrEqual(pair.minimum);
});

test("admin review deep link recovers from a failed read without loading unrelated private queues", async ({ context, page }) => {
  const id = "a1980000-0000-4000-8000-000000000001";
  const user = { id, aud: "authenticated", role: "authenticated", email: "admin@qa.invalid", app_metadata: {}, user_metadata: {} };
  const expiry = Math.floor(Date.now() / 1000) + 3_600;
  const token = [
    Buffer.from(JSON.stringify({ alg: "HS256", typ: "JWT" })).toString("base64url"),
    Buffer.from(JSON.stringify({ sub: id, exp: expiry, role: "authenticated" })).toString("base64url"),
    "local-fixture",
  ].join(".");
  await context.addInitScript((session) => localStorage.setItem("sb-127-auth-token", JSON.stringify(session)), {
    access_token: token, refresh_token: "local-fixture", expires_at: expiry, user,
  });
  let shouldFail = true;
  let educationMalformed = true;
  const reads: string[] = [];
  await context.route("http://127.0.0.1:43179/**", (route) => {
    const { pathname } = new URL(route.request().url());
    const headers = { "access-control-allow-origin": "*" };
    reads.push(pathname);
    if (pathname === "/auth/v1/user") return route.fulfill({ headers, json: user });
    if (pathname === "/rest/v1/profiles") return route.fulfill({ headers, json: { id, name: "Synthetic Admin", role: "member" } });
    if (pathname === "/rest/v1/rpc/has_role") return route.fulfill({ headers, json: true });
    if (pathname === "/rest/v1/rpc/read_member_education_desk")
      return route.fulfill({ headers, json: educationMalformed ? [] : { editor: true, reviewer: false, items: [] } });
    if (pathname === "/rest/v1/certifications" && shouldFail)
      return route.fulfill({ headers, status: 503, json: { message: "Synthetic failure" } });
    return route.fulfill({ headers, json: [] });
  });
  await page.goto("/admin?section=reviews&destination=hq-certifications");
  await expect(page.getByRole("heading", { name: "Approvals", exact: true })).toBeVisible();
  await expect(page.getByText("Could not load certifications.")).toBeVisible();
  await expect(page.getByText("No certifications submitted yet.")).toHaveCount(0);
  await expect(page.getByText("No videos are waiting for review.")).toBeVisible();
  expect(reads).not.toContain("/rest/v1/waitlist_entries");
  expect(reads).not.toContain("/rest/v1/youth_consents");
  shouldFail = false;
  await page.getByRole("button", { name: "Retry certifications" }).click();
  await expect(page.getByText("No certifications submitted yet.")).toBeVisible();
  await expect(page.getByText("Could not load the education review workspace.")).toBeVisible();
  educationMalformed = false;
  await page.getByRole("button", { name: "Retry review workspace" }).click();
  await expect(page.getByRole("button", { name: "Create resource draft" })).toBeVisible();
  await expect(page.locator("html")).toHaveAttribute("data-hydrated", "true");
  const compact = page.getByRole("combobox", { name: "HQ section", exact: true });
  if (await compact.isVisible()) {
    await compact.focus();
    await compact.press("ArrowDown");
    await expect(compact).toHaveValue("operations");
    await expect(compact).toBeFocused();
    await expect(page.getByRole("heading", { name: "Payments & operations", exact: true })).toBeVisible();
  } else {
    await page.getByRole("button", { name: "Payments & operations", exact: true }).click();
    await expect(page.getByRole("heading", { name: "Payments & operations", exact: true })).toBeFocused();
  }
  await expect(page).toHaveURL(/section=operations/);
  await page.goBack();
  await expect(page).toHaveURL(/section=reviews&destination=hq-certifications/);
  await expect(page.getByRole("heading", { name: "Approvals", exact: true })).toBeVisible();
  await expect(page.locator("#hq-certifications")).toBeFocused();

});

test("trainer Trybe audience links use the server feed and retain their selection on reload", async ({ page }) => {
  const trainer = "b1990000-0000-4000-8000-000000000001";
  const feed = `coach-${trainer}`;
  const requested: unknown[] = [];
  await page.route("http://127.0.0.1:43179/rest/v1/rpc/read_trybe_feed", (route) => {
    requested.push(route.request().postDataJSON());
    return route.fulfill({ json: [], headers: { "access-control-allow-origin": "*" } });
  });
  await page.goto(`/trybes?t=${feed}&audience=subscribers`);
  await expect(page.locator("html")).toHaveAttribute("data-hydrated", "true");
  await expect(page.getByRole("button", { name: "Subscribers", exact: true })).toHaveAttribute("aria-pressed", "true");
  await expect(page.getByText("This feed is reserved for eligible subscribers to this trainer.")).toBeVisible();
  await expect.poll(() => requested).toContainEqual({ p_owner: null, p_feed: feed, p_page: 0, p_audience: "subscribers" });
  await page.getByRole("button", { name: "Public", exact: true }).click();
  await expect(page).toHaveURL(/audience=public/);
  await page.reload();
  await expect(page.getByRole("button", { name: "Public", exact: true })).toHaveAttribute("aria-pressed", "true");
});

test("program discovery distinguishes free, paid and member-only listings when filters change", async ({ page }) => {
  const rows = [
    { id: "a2150000-0000-4000-8000-000000000011", title: "Printable mobility plan", media_format: "pdf", access_mode: "free", price_cents: 0 },
    { id: "a2150000-0000-4000-8000-000000000012", title: "Hybrid strength guide", media_format: "mixed", access_mode: "native", price_cents: 2400 },
    { id: "a2150000-0000-4000-8000-000000000013", title: "Member video series", media_format: "video", access_mode: "members", price_cents: 0 },
  ].map(row => ({
    ...row, description: "Approved synthetic description", trainer_id: "a2150000-0000-4000-8000-000000000010",
    trainer_name: "Test trainer", cover_url: "", duration_weeks: 4, difficulty: "Beginner",
    access_period: "lifetime", daily_minutes: 20, popularity_floor: null,
  }));
  await page.route("http://127.0.0.1:43179/rest/v1/rpc/search_program_directory", route => {
    const filters = route.request().postDataJSON();
    return route.fulfill({
      json: rows.filter(row => (filters.p_format === "all" || row.media_format === filters.p_format)
        && (filters.p_access === "all" || row.access_mode === filters.p_access
          || (filters.p_access === "paid" && row.access_mode === "native"))),
      headers: { "access-control-allow-origin": "*" },
    });
  });
  await page.goto("/programs");
  await expect(page.getByRole("heading",{name:"Printable mobility plan"})).toBeVisible();
  await expect(page.getByText("$24.00 · one-time purchase")).toBeVisible();
  await expect(page.getByText("Membership required",{exact:true})).toBeVisible();
  const quick = page.getByRole("group",{name:"Quick program filters"});
  const paid = quick.getByRole("button",{name:"Paid",exact:true});
  await paid.focus();
  await page.keyboard.press("Enter");
  await expect(page.getByRole("heading",{name:"Hybrid strength guide"})).toBeVisible();
  await expect(page.getByRole("heading",{name:"Printable mobility plan"})).toHaveCount(0);
  await expect(page.getByRole("heading",{name:"Member video series"})).toHaveCount(0);
  await page.getByRole("button",{name:"Clear program filters",exact:true}).click();
  await expect(page.getByRole("heading",{name:"Printable mobility plan"})).toBeVisible();
  await expect(page.getByRole("button",{name:"My program library"})).toHaveCount(0);
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(await page.evaluate(() => innerWidth));
});

test("missing routes give keyboard users a way home", async ({ page }) => {
  await page.goto("/missing-launch-fixture");
  const heading = page.getByRole("heading", { name: "Page not found", exact: true });
  await expect(heading).toBeVisible();
  await expect(heading).toBeFocused();
  const main = page.getByRole("main");
  await expect(main).toHaveCount(1);
  await expect(main).toMatchAriaSnapshot(`
    - region "Page not found":
      - heading "Page not found" [level=1]
      - paragraph: This page may have moved. Return home to find workouts, programs or trainers.
      - link "Go home"
  `);
  await page.getByRole("link", { name: "Go home", exact: true }).press("Enter");
  await expect(page).toHaveURL(/\/$/);
});

test("trainer and program details distinguish loading, failure and unavailable access", async ({ page }) => {
  const id = "a1980000-0000-4000-8000-000000000091";
  const headers = { "access-control-allow-origin": "*" };
  let settleTrainer!: () => void;
  const firstTrainer = new Promise<void>((resolve) => { settleTrainer = resolve; });
  let trainerCalls = 0;
  await page.route("**/api/public/trainers", async (route) => {
    if (++trainerCalls === 1) {
      await firstTrainer;
      return route.fulfill({ status: 503, json: {} });
    }
    return route.fulfill({ json: { trainers: [] } });
  });
  await page.goto(`/trainers/${id}`, { waitUntil: "domcontentloaded" });
  await expect(page.getByRole("status").filter({ hasText: "Loading trainer" })).toBeVisible();
  settleTrainer();
  await expect(page.getByRole("alert").filter({ hasText: "Unable to load this profile" })).toBeVisible();
  await page.getByRole("button", { name: "Retry profile" }).press("Enter");
  await expect(page.getByText("Trainer not found or not currently verified.")).toBeVisible();

  let programCalls = 0;
  await page.route("http://127.0.0.1:43179/rest/v1/trainer_programs?**", (route) =>
    ++programCalls === 1
      ? route.fulfill({ headers, status: 400, json: { message: "Synthetic read failure" } })
      : route.fulfill({ headers, json: [] }),
  );
  await page.goto(`/programs/${id}?payment=received`);
  await expect(page.getByRole("alert").filter({ hasText: "could not load this program" })).toBeVisible();
  await expect(page.getByText("Returned from checkout. Access appears after the server verifies your payment.")).toBeVisible();
  await page.getByRole("button", { name: "Retry program" }).press("Enter");
  await expect(page.getByText("This program is unavailable, unpublished, or restricted to existing members.")).toBeVisible();
  await expect(page.getByRole("button", { name: /enroll|buy|download|purchase/i })).toHaveCount(0);
});

test("wallet recovers a failed owner profile read without presenting a balance or opening checkout", async ({ page, context }) => {
  const id = "a1980000-0000-4000-8000-000000000092";
  const exp = Math.floor(Date.now() / 1000) + 3600;
  const user = { id, aud: "authenticated", role: "authenticated", email: "wallet@qa.invalid", app_metadata: {}, user_metadata: {} };
  const accessToken = [
    Buffer.from(JSON.stringify({ alg: "HS256", typ: "JWT" })).toString("base64url"),
    Buffer.from(JSON.stringify({ exp, sub: id, role: "authenticated" })).toString("base64url"),
    "synthetic-wallet",
  ].join(".");
  await context.addInitScript((session) => localStorage.setItem("sb-127-auth-token", JSON.stringify(session)), {
    access_token: accessToken, refresh_token: "synthetic-wallet", expires_at: exp, user,
  });
  let ready = false;
  await page.route("http://127.0.0.1:43179/**", (route) => {
    const url = new URL(route.request().url());
    const headers = { "access-control-allow-origin": "*" };
    if (url.pathname === "/auth/v1/user") return route.fulfill({ headers, json: user });
    if (url.pathname === "/rest/v1/profiles" && url.searchParams.get("select") === "*") {
      expect(url.searchParams.get("id")).toBe(`eq.${id}`);
      return ready
        ? route.fulfill({ headers, json: { id, role: "member", name: "Synthetic member", tokens: 3, ledger: [] } })
        : route.fulfill({ headers, status: 400, json: { message: "Synthetic wallet read failure" } });
    }
    return route.fulfill({ headers, json: [] });
  });
  await page.goto("/wallet");
  const purchase = page.getByRole("button", { name: "Buy 1 token for $5", exact: true });
  await expect(page.getByRole("alert").filter({ hasText: "Could not load your wallet" })).toBeVisible();
  const paused = process.env["STRIPE_NEW_COLLECTION_PAUSED"] === "true";
  if (paused) await expect(purchase).toHaveCount(0);
  else await expect(purchase).toBeDisabled();
  await expect(page.getByRole("heading", { name: "History" })).toHaveCount(0);
  ready = true;
  await page.getByRole("button", { name: "Retry wallet" }).press("Enter");
  await expect(page.getByText("tokens · $15 value")).toBeVisible();
  await expect(page.getByRole("heading", { name: "History" })).toBeVisible();
  if (paused) await expect(purchase).toHaveCount(0);
  else await expect(purchase).toBeEnabled();
});

test("collection hold hides wallet purchases from guests", async ({ page }) => {
  test.skip(process.env["STRIPE_NEW_COLLECTION_PAUSED"] !== "true", "Requires the isolated collection-hold deployment profile");
  await page.goto("/wallet");
  await expect(page.getByRole("heading", { name: "Wallet", exact: true })).toBeVisible();
  await expect(page.getByText("New token purchases are currently unavailable.", { exact: true })).toBeVisible();
  await expect(page.getByRole("link", { name: /sign in to buy/i })).toHaveCount(0);
  await expect(page.getByRole("button", { name: /buy.*token/i })).toHaveCount(0);
  await expect(page.getByRole("heading", { name: "History", exact: true })).toHaveCount(0);
});
