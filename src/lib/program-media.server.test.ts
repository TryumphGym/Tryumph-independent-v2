// @vitest-environment node
import { beforeEach, describe, it, expect, vi } from "vitest";
const f = vi.hoisted(() => ({
  env: {} as Record<string, string>,
  rpc: vi.fn(),
  single: vi.fn(),
  getUser: vi.fn(),
  profile: vi.fn(),
  signStorage: vi.fn(),
}));
vi.mock("@tanstack/react-start/server", () => ({
  getRequest: () => ({
    headers: new Headers({ authorization: "Bearer fixture-token" }),
  }),
}));
vi.mock("./runtime-env.server", () => ({
  runtimeEnv: (name: string) => f.env[name],
}));
vi.mock("@/integrations/supabase/client.server", () => ({
  supabaseAdmin: {
    rpc: f.rpc,
    storage: { from: () => ({ createSignedUrl: f.signStorage }) },
    auth: { getUser: f.getUser },
    from: () => {
      const b = {
        select: () => b,
        eq: () => b,
        single: f.single,
        maybeSingle: f.profile,
      };
      return b;
    },
  },
}));
import {
  assertProgramMediaReady,
  programPlayback,
  signProgramPath,
} from "./program-media.server";
import { signVideoPath } from "./video-playback.server";
const guid = "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa";
beforeEach(() => {
  f.env = {
    SUPABASE_URL: "https://qa-storage.example.invalid",
    BUNNY_STREAM_LIBRARY_ID: "123",
    BUNNY_STREAM_TOKEN_KEY: "public-fixture-key",
    BUNNY_PROGRAM_LIBRARY_ID: "999",
    BUNNY_PROGRAM_TOKEN_KEY: "protected-fixture-key",
  };
  f.rpc.mockReset();
  f.signStorage.mockReset();
  f.single.mockReset();
  f.getUser.mockReset();
  f.profile.mockReset();
});
describe("program media access fails closed (signing is real; provider delivery unverified)", () => {
  it("does not issue protected links before independent provider security verification", async () => {
    expect(() => assertProgramMediaReady()).toThrow("independently verified");
    await expect(
      signProgramPath(`bunny:999:${guid}`, "program"),
    ).rejects.toThrow("not configured");
  });
  it("requires separate libraries and signs only the configured protected library", async () => {
    f.env["BUNNY_PROGRAM_MEDIA_VERIFIED"] = "true";
    f.env["BUNNY_PROGRAM_LIBRARY_ID"] = "123";
    expect(() => assertProgramMediaReady()).toThrow();
    f.env["BUNNY_PROGRAM_LIBRARY_ID"] = "999";
    await expect(
      signProgramPath(`bunny:123:${guid}`, "program"),
    ).rejects.toThrow("mismatch");
    await expect(signVideoPath(`bunny:999:${guid}`)).rejects.toThrow(
      "not configured",
    );
  });
  it("signs a bounded protected embed with its separate server key and never returns that key", async () => {
    f.env["BUNNY_PROGRAM_MEDIA_VERIFIED"] = "true";
    const url = new URL(await signProgramPath(`bunny:999:${guid}`, "program"));
    const expires = Number(url.searchParams.get("expires"));
    expect(expires - Math.floor(Date.now() / 1000)).toBeGreaterThan(895);
    expect(expires - Math.floor(Date.now() / 1000)).toBeLessThanOrEqual(900);
    const digest = await crypto.subtle.digest(
      "SHA-256",
      new TextEncoder().encode(`protected-fixture-key${guid}${expires}`),
    );
    expect(url.searchParams.get("token")).toBe(
      [...new Uint8Array(digest)]
        .map((v) => v.toString(16).padStart(2, "0"))
        .join(""),
    );
    expect(url.toString()).not.toContain("protected-fixture-key");
  });
  it("checks entitlement before loading metadata or signing, including selected variations", async () => {
    f.env["BUNNY_PROGRAM_MEDIA_VERIFIED"] = "true";
    f.rpc.mockResolvedValueOnce({ data: null, error: { message: "denied" } });
    await expect(
      programPlayback("member", "edition", "step", "variation"),
    ).rejects.toThrow("denied");
    expect(f.single).not.toHaveBeenCalled();
    f.rpc.mockResolvedValueOnce({
      data: [{ id: guid, path: `bunny:999:${guid}`, access_scope: "program" }],
      error: null,
    });
    f.single.mockResolvedValueOnce({
      data: {
        id: guid,
        title: "Approved",
        minutes: 20,
        breaks: [180],
        break_seconds: 15,
      },
      error: null,
    });
    f.rpc.mockResolvedValueOnce({ data: "usage-id", error: null });
    const r = await programPlayback("member", "edition", "step", "variation");
    expect(f.rpc).toHaveBeenCalledWith("program_media_access", {
      p_user: "member",
      p_edition: "edition",
      p_step: "step",
      p_variation: "variation",
    });
    expect(r.video.breaks).toEqual([]);
    expect(r.url).toContain("loop=true");
    expect(JSON.stringify(r)).not.toContain("bunny:");
    expect(JSON.stringify(r)).not.toContain("access_scope");
  });
});

it("bounds private credentials by entitlement expiry and refuses expired access before signing or usage recording", async () => {
  f.env["BUNNY_PROGRAM_MEDIA_VERIFIED"] = "true";
  const deadline = new Date(Date.now() + 45000).toISOString();
  f.rpc
    .mockResolvedValueOnce({
      data: [
        {
          id: guid,
          path: `bunny:999:${guid}`,
          access_scope: "program",
          ads_allowed: false,
          access_expires_at: deadline,
        },
      ],
      error: null,
    })
    .mockResolvedValueOnce({ data: "usage", error: null });
  f.single.mockResolvedValueOnce({
    data: {
      id: guid,
      title: "Approved",
      minutes: 20,
      breaks: [180],
      break_seconds: 15,
    },
    error: null,
  });
  const r = await programPlayback("member", "edition", "step");
  expect(
    Number(new URL(r.url).searchParams.get("expires")),
  ).toBeLessThanOrEqual(Math.floor(new Date(deadline).getTime() / 1000));
  expect(r.video.breaks).toEqual([]);
  f.rpc.mockResolvedValueOnce({
    data: [
      {
        id: guid,
        path: `bunny:999:${guid}`,
        access_scope: "program",
        access_expires_at: new Date(Date.now() - 1000).toISOString(),
      },
    ],
    error: null,
  });
  await expect(programPlayback("member", "edition", "step")).rejects.toThrow(
    "expired",
  );
  expect(f.single).toHaveBeenCalledTimes(1);
});

it("does not extend the Bunny grant when metadata and usage calls take time", async () => {
  f.env["BUNNY_PROGRAM_MEDIA_VERIFIED"] = "true";
  const started = Date.parse("2026-12-04T12:00:00.100Z");
  const deadline = started + 10_000;
  const clock = vi.spyOn(Date, "now").mockReturnValue(started);
  try {
    const access = {
      data: [
        {
          id: guid,
          path: `bunny:999:${guid}`,
          access_scope: "program",
          access_expires_at: new Date(deadline).toISOString(),
        },
      ],
      error: null,
    };
    f.single.mockResolvedValue({
      data: {
        id: guid,
        title: "Approved",
        minutes: 20,
        breaks: [],
        break_seconds: 15,
      },
      error: null,
    });
    f.rpc.mockResolvedValueOnce(access).mockImplementationOnce(async () => {
      clock.mockReturnValue(started + 7000);
      return { data: "usage-id", error: null };
    });
    const result = await programPlayback("member", "edition", "step");
    const tokenExpiry = Number(new URL(result.url).searchParams.get("expires"));
    expect(tokenExpiry).toBe(Math.floor(deadline / 1000));
    expect(result.expiresAt).toBe(tokenExpiry * 1000);

    clock.mockReturnValue(started);
    f.rpc.mockResolvedValueOnce(access).mockImplementationOnce(async () => {
      clock.mockReturnValue(deadline + 1000);
      return { data: "just-recorded-before-expiry", error: null };
    });
    await expect(programPlayback("member", "edition", "step")).rejects.toThrow(
      "Program access expired",
    );
  } finally {
    clock.mockRestore();
  }
});

it("suppresses public water-break ads when the entitlement is a purchased program", async () => {
  f.rpc
    .mockResolvedValueOnce({
      data: [
        {
          id: guid,
          path: `bunny:123:${guid}`,
          access_scope: "public",
          ads_allowed: false,
        },
      ],
      error: null,
    })
    .mockResolvedValueOnce({ data: "usage", error: null });
  f.single.mockResolvedValueOnce({
    data: {
      id: guid,
      title: "Reusable public workout",
      minutes: 20,
      breaks: [180, 360],
      break_seconds: 15,
    },
    error: null,
  });
  expect(
    (await programPlayback("member", "edition", "step")).video.breaks,
  ).toEqual([]);
});

function programAccessFixture() {
  return {
    data: [
      {
        id: guid,
        path: `bunny:123:${guid}`,
        access_scope: "public",
        ads_allowed: true,
      },
    ],
    error: null,
  };
}

it("rejects paused and registration-required program workouts before usage recording", async () => {
  f.rpc.mockResolvedValueOnce(programAccessFixture());
  f.single.mockResolvedValueOnce({
    data: { category: "Homeschool PE", registration_required: false },
    error: null,
  });
  await expect(programPlayback("member", "edition", "step")).rejects.toThrow(
    "not available",
  );
  expect(f.rpc).toHaveBeenCalledOnce();
  expect(f.getUser).not.toHaveBeenCalled();

  f.rpc.mockClear().mockResolvedValueOnce(programAccessFixture());
  f.single.mockResolvedValueOnce({
    data: { category: "Strength", registration_required: true },
    error: null,
  });
  f.getUser.mockResolvedValueOnce({
    data: { user: { id: "member", is_anonymous: true } },
    error: null,
  });
  await expect(programPlayback("member", "edition", "step")).rejects.toThrow(
    "Free account registration required",
  );
  expect(f.rpc).toHaveBeenCalledOnce();
});

it("verifies the registered player identity before issuing a bounded program grant", async () => {
  f.rpc
    .mockResolvedValueOnce(programAccessFixture())
    .mockResolvedValueOnce({ data: true, error: null })
    .mockResolvedValueOnce({ data: "usage", error: null });
  f.single.mockResolvedValueOnce({
    data: {
      id: guid,
      title: "Registered workout",
      minutes: 20,
      breaks: [180],
      break_seconds: 15,
      category: "Strength",
      registration_required: true,
    },
    error: null,
  });
  f.getUser.mockResolvedValueOnce({
    data: { user: { id: "member", is_anonymous: false } },
    error: null,
  });
  f.profile.mockResolvedValueOnce({ data: { id: "member" }, error: null });
  const result = await programPlayback("member", "edition", "step");
  expect(result.expiresAt).toBeLessThanOrEqual(Date.now() + 300_000);
  expect(result.video.breaks).toEqual([180]);
  expect(result.video).not.toHaveProperty("registration_required");
  expect(f.rpc.mock.calls.map(([name]) => name)).toEqual([
    "program_media_access",
    "account_can_act",
    "start_bound_program_usage",
  ]);
});


it.each(["valid", "foreign origin", "wrong path", "late expiry"] as const)(
  "handles a %s demonstration image grant before recording program usage",
  async (scenario) => {
    const path = "trainer/demo image.png";
    const deadline = Date.now() + 60000;
    f.rpc.mockResolvedValueOnce({ data: [{
      ...programAccessFixture().data[0], image_path: path,
      access_expires_at: new Date(deadline).toISOString(),
    }], error: null }).mockResolvedValueOnce({ data: "usage", error: null });
    f.single.mockResolvedValueOnce({ data: { id: guid, title: "Demo", minutes: 20 }, error: null });
    const origin = scenario === "foreign origin" ? "https://foreign.example.invalid" : f.env["SUPABASE_URL"];
    const grantPath = scenario === "wrong path" ? "trainer/foreign.png" : "trainer/demo%20image.png";
    const expiry = Math.floor(Date.now() / 1000) + (scenario === "late expiry" ? 90 : 45);
    const body = Buffer.from(JSON.stringify({ exp: expiry })).toString("base64url");
    const signedUrl = `${origin}/storage/v1/object/sign/program-demonstrations/${grantPath}?token=test.${body}.test`;
    f.signStorage.mockResolvedValueOnce({ data: { signedUrl }, error: null });

    if (scenario === "valid") {
      expect((await programPlayback("member", "edition", "step")).imageUrl).toBe(signedUrl);
      expect(f.rpc).toHaveBeenLastCalledWith("start_bound_program_usage", expect.objectContaining({
        p_user: "member", p_edition: "edition", p_step: "step",
        p_expected: expect.objectContaining({ image: path }),
        p_grant_expires: expect.any(String),
      }));
    } else {
      await expect(programPlayback("member", "edition", "step")).rejects.toThrow("Approved image unavailable");
      expect(f.rpc).toHaveBeenCalledTimes(1);
    }
    expect(f.signStorage).toHaveBeenCalledWith(path, expect.any(Number));
    expect(f.signStorage.mock.calls[0]?.[1]).toBeLessThan(60);
  },
);

it("does not start usage when the playback asset cannot produce a grant", async () => {
  f.env["BUNNY_PROGRAM_MEDIA_VERIFIED"] = "true";
  f.rpc.mockResolvedValueOnce({
    data: [{ id: guid, path: `bunny:123:${guid}`, access_scope: "program" }],
    error: null,
  });
  f.single.mockResolvedValueOnce({ data: { id: guid, title: "Approved", minutes: 20 }, error: null });
  await expect(programPlayback("member", "edition", "step")).rejects.toThrow("library mismatch");
  expect(f.rpc).toHaveBeenCalledExactlyOnceWith("program_media_access", {
    p_user: "member", p_edition: "edition", p_step: "step",
  });
});

it("withholds a signed grant when the final bound usage check rejects a changed source", async () => {
  f.rpc.mockResolvedValueOnce(programAccessFixture())
    .mockResolvedValueOnce({ data: null, error: { message: "Program media or entitlement changed" } });
  f.single.mockResolvedValueOnce({
    data: { id: guid, title: "Approved", minutes: 20, category: "Strength", registration_required: false },
    error: null,
  });
  await expect(programPlayback("member", "edition", "step")).rejects.toThrow("Program playback authorization unavailable");
  expect(f.rpc).toHaveBeenLastCalledWith("start_bound_program_usage", expect.objectContaining({
    p_expected: { video: guid, path: `bunny:123:${guid}`, scope: "public", ads: true, image: null, registration: false, category: "Strength" },
  }));
});
