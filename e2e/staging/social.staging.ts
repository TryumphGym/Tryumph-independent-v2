import { randomUUID } from "node:crypto";
import { expect, test, type APIRequestContext } from "@playwright/test";
import { restrictStagingNetwork } from "./staging-network";

const qaOrigin = "https://tryumph-qa.mackenzie-anne-ryan.workers.dev";
const qaDatabase = "https://nrnivekaxbmkkpvyuwyp.supabase.co";
const trybe = "g-beginner";
type Fixture = { email: string; password: string; id: string };
type Actor = { id: string; bearer: string };

function socialApi(request: APIRequestContext) {
  expect(process.env["TRYUMPH_ISOLATED_STAGING_CONFIRMED"]).toBe("yes");
  expect(process.env["TRYUMPH_STAGING_ORIGIN"]).toBe(qaOrigin);
  expect(process.env["TRYUMPH_STAGING_SUPABASE_URL"]).toBe(qaDatabase);
  const key = process.env["TRYUMPH_STAGING_SUPABASE_PUBLISHABLE_KEY"];
  test.skip(
    !key?.startsWith("sb_publishable_"),
    "Hosted social test needs the QA publishable key",
  );
  const fixtures: Record<string, Fixture> = JSON.parse(
    process.env["TRYUMPH_QA_ACCOUNTS_JSON"] ?? "{}",
  );
  async function api(
    path: string,
    method: string,
    actor?: Actor,
    data?: object,
  ) {
    return request.fetch(qaDatabase + path, {
      method,
      headers: {
        apikey: key!,
        prefer: "return=representation",
        ...(actor ? { authorization: `Bearer ${actor.bearer}` } : {}),
      },
      data,
      maxRedirects: 0,
    });
  }
  async function login(role: string): Promise<Actor> {
    const f = fixtures[role];
    if (!f) throw new Error(`Missing QA fixture for ${role}`);
    const res = await api(
      "/auth/v1/token?grant_type=password",
      "POST",
      undefined,
      { email: f.email, password: f.password },
    );
    expect(res.status(), `Authenticate ${role}`).toBe(200);
    const body = await res.json();
    expect(body.user?.id === f.id).toBe(true);
    return { id: f.id, bearer: body.access_token };
  }
  return { api, login };
}

test("private Trybe posts and replies persist for members only", async ({
  request,
}) => {
  const { api, login } = socialApi(request);
  const [owner, member, outsider] = await Promise.all([
    login("MEMBER_A"),
    login("MEMBER_B"),
    login("UNVERIFIED_TRAINER"),
  ]);
  expect(new Set([owner.id, member.id, outsider.id]).size).toBe(3);
  const id = randomUUID();
  const replyId = randomUUID();
  const membership = "/rest/v1/trybe_memberships";
  const path = (actor: Actor) =>
    `${membership}?trybe_id=eq.${trybe}&user_id=eq.${actor.id}`;
  const post = `/rest/v1/posts?id=eq.${id}`;
  const reply = `/rest/v1/post_comments?id=eq.${replyId}`;
  const added: Actor[] = [];
  let postCreated = false;
  let replyCreated = false;
  try {
    const outsiderMembership = await api(path(outsider), "GET", outsider);
    expect(outsiderMembership.status()).toBe(200);
    expect(await outsiderMembership.json()).toEqual([]);
    for (const actor of [owner, member]) {
      const row = await api(path(actor), "GET", actor);
      expect(row.status()).toBe(200);
      if ((await row.json()).length === 0) {
        const result = await api(membership, "POST", actor, {
          user_id: actor.id,
          trybe_id: trybe,
        });
        expect(result.status(), "create membership").toBe(201);
        added.push(actor);
      }
    }
    const created = await api("/rest/v1/posts", "POST", owner, {
      id,
      author_id: owner.id,
      author_name: "QA Fixture",
      trybe,
      kind: "Win",
      text: "Synthetic QA private post",
      visibility: "private",
    });
    postCreated = created.status() === 201;
    expect(postCreated).toBe(true);
    expect(
      await (await api(post + "&select=id", "GET", member)).json(),
    ).toEqual([{ id }]);
    for (const actor of [undefined, outsider]) {
      const hidden = await api(post + "&select=id", "GET", actor);
      if (hidden.ok()) expect(await hidden.json()).toEqual([]);
      else expect([401, 403]).toContain(hidden.status());
    }
    const comment = await api("/rest/v1/post_comments", "POST", member, {
      id: replyId,
      post_id: id,
      author_id: member.id,
      author_name: "QA Fixture",
      text: "Synthetic QA private reply",
    });
    replyCreated = comment.status() === 201;
    expect(replyCreated).toBe(true);
    expect(
      await (await api(reply + "&select=id", "GET", owner)).json(),
    ).toEqual([{ id: replyId }]);
    const denied = await api("/rest/v1/post_comments", "POST", outsider, {
      post_id: id,
      author_id: outsider.id,
      author_name: "QA Fixture",
      text: "Unauthorized QA reply",
    });
    expect([401, 403]).toContain(denied.status());
  } finally {
    const cleanups = [];
    if (replyCreated)
      cleanups.push((await api(reply, "DELETE", member)).status());
    if (postCreated) cleanups.push((await api(post, "DELETE", owner)).status());
    for (const actor of added)
      cleanups.push((await api(path(actor), "DELETE", actor)).status());
    expect(cleanups.every((status) => [200, 204].includes(status))).toBe(true);
  }
});

test("friend acceptance and accountability flags are private and revocable", async ({
  request,
}) => {
  const { api, login } = socialApi(request);
  const [a, b, outsider] = await Promise.all([
    login("MEMBER_A"),
    login("MEMBER_B"),
    login("UNVERIFIED_TRAINER"),
  ]);
  expect(new Set([a.id, b.id, outsider.id]).size).toBe(3);
  const requests = "/rest/v1/friend_requests";
  const between = `${requests}?or=(and(requester_id.eq.${a.id},recipient_id.eq.${b.id}),and(requester_id.eq.${b.id},recipient_id.eq.${a.id}))`;
  const edge = (owner: Actor, other: Actor) =>
    `/rest/v1/friendships?user_id=eq.${owner.id}&friend_id=eq.${other.id}`;
  async function rows(path: string, actor: Actor) {
    const response = await api(path, "GET", actor);
    expect(response.status()).toBe(200);
    return response.json();
  }
  for (const actor of [a, b]) expect(await rows(between, actor)).toEqual([]);
  expect(await rows(edge(a, b), a)).toEqual([]);
  expect(await rows(edge(b, a), b)).toEqual([]);
  let created = false;
  try {
    const requested = await api(requests, "POST", a, {
      requester_id: a.id,
      recipient_id: b.id,
      requester_name: "QA Fixture",
      recipient_name: "QA Fixture",
    });
    created = requested.status() === 201;
    expect(created).toBe(true);
    expect(await rows(between, outsider)).toEqual([]);
    expect(await rows(between, b)).toHaveLength(1);
    const acceptance = { p_requester_id: a.id };
    const accept = "/rest/v1/rpc/accept_friend_request";
    expect((await api(accept, "POST", outsider, acceptance)).ok()).toBe(false);
    expect((await api(accept, "POST", b, acceptance)).ok()).toBe(true);
    expect((await api(accept, "POST", b, acceptance)).ok()).toBe(true);
    for (const [owner, other] of [
      [a, b],
      [b, a],
    ] as const) {
      const path = edge(owner, other);
      expect(await rows(path, owner)).toHaveLength(1);
      const update = await api(path, "PATCH", owner, { partner: true });
      expect(update.status()).toBe(200);
      expect(await rows(path + "&select=partner", owner)).toEqual([
        { partner: true },
      ]);
      expect(await rows(path, outsider)).toEqual([]);
    }
    expect(
      (await api(edge(a, b), "PATCH", a, { partner: false })).status(),
    ).toBe(200);
    expect(await rows(edge(a, b) + "&select=partner", a)).toEqual([
      { partner: false },
    ]);
  } finally {
    if (created) {
      expect(
        (
          await api("/rest/v1/rpc/unfriend_user", "POST", a, {
            p_friend_id: b.id,
          })
        ).ok(),
      ).toBe(true);
      expect(await rows(between, a)).toEqual([]);
      expect(await rows(edge(a, b), a)).toEqual([]);
      expect(await rows(edge(b, a), b)).toEqual([]);
    }
  }
});

test.describe("mobile Trybes", () => {
  test.use({
    viewport: { width: 390, height: 844 },
    hasTouch: true,
    isMobile: true,
  });

  test("member can open the Trybes feed at mobile width", async ({
    context,
    page,
  }) => {
    expect(process.env["TRYUMPH_ISOLATED_STAGING_CONFIRMED"]).toBe("yes");
    expect(process.env["TRYUMPH_STAGING_ORIGIN"]).toBe(qaOrigin);
    expect(process.env["TRYUMPH_STAGING_SUPABASE_URL"]).toBe(qaDatabase);
    const fixtures: Record<string, Fixture> = JSON.parse(
      process.env["TRYUMPH_QA_ACCOUNTS_JSON"] ?? "{}",
    );
    const member = fixtures["MEMBER_A"];
    if (!member) throw new Error("Missing synthetic member fixture");
    await restrictStagingNetwork(context, qaOrigin, qaDatabase);
    await page.goto(qaOrigin + "/account");
    await expect(page.locator("html")).toHaveAttribute("data-hydrated", "true");
    await page
      .getByRole("button", { name: "Already have an account? Sign in" })
      .click();
    await page.getByPlaceholder("Email", { exact: true }).fill(member.email);
    await page
      .getByPlaceholder("Password", { exact: true })
      .fill(member.password);
    const token = page.waitForResponse(
      (response) =>
        response
          .url()
          .startsWith(qaDatabase + "/auth/v1/token?grant_type=password") &&
        response.request().method() === "POST",
    );
    await page
      .getByRole("button", { name: "Sign in", exact: true })
      .last()
      .click();
    const response = await token;
    expect(response.status()).toBe(200);
    expect((await response.json())?.user?.id === member.id).toBe(true);
    await expect(page).toHaveURL(qaOrigin + "/", { timeout: 25000 });
    await page.goto(qaOrigin + "/trybes");
    await expect(page.getByRole("heading", { name: "Your Trybe feed" })).toBeVisible();
    const directory = page.getByText("Find friends and accountability partners · voluntary directory", { exact: true });
    await expect(directory).toBeVisible();
    await directory.click();
    await expect(page.locator("details").filter({ has: directory })).toHaveAttribute("open", "");
    const overflow = await page.evaluate(
      () => document.documentElement.scrollWidth - innerWidth,
    );
    expect(overflow).toBeLessThanOrEqual(1);
    await context.unrouteAll({ behavior: "wait" });
  });
});
