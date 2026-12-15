// @vitest-environment node
import { beforeEach, expect, it, vi } from "vitest";

const f = vi.hoisted(() => ({
  enabled: true,
  rpc: vi.fn(),
  from: vi.fn(),
  sign: vi.fn(),
  header: vi.fn(),
}));
vi.mock("@tanstack/react-start", () => ({
  createServerFn: () => {
    const builder = {
      middleware: () => builder,
      inputValidator: () => builder,
      handler: (handle: unknown) => handle,
    };
    return builder;
  },
}));
vi.mock("@tanstack/react-start/server", () => ({
  setResponseHeader: f.header,
}));
vi.mock("@/integrations/supabase/auth-middleware", () => ({
  requireSupabaseAuth: {},
}));
vi.mock("./runtime-env.server", () => ({
  runtimeEnv: (name: string) =>
    name === "SUPABASE_URL"
      ? "https://storage.example"
      : name === "PROGRAM_DOWNLOADS_VERIFIED" && f.enabled
        ? "true"
        : undefined,
}));
vi.mock("@/integrations/supabase/client.server", () => ({
  supabaseAdmin: { rpc: f.rpc, storage: { from: f.from } },
}));

import {
  getProgramDownload,
  previewProgramAsset,
} from "./program-assets.functions";

const issue = getProgramDownload as unknown as (input: {
  context: { userId: string };
  data: {
    owner: string;
    editionId: string;
    assetId: string;
    disposition: "view" | "download";
  };
}) => Promise<string>;

const input = {
  context: { userId: "synthetic-member" },
  data: { owner: "synthetic-member", editionId: "edition", assetId: "asset" },
};

const signedUrl = (
  expires: number,
  origin = "https://storage.example",
  path = "trainer/guide.pdf",
) =>
  `${origin}/storage/v1/object/sign/program-downloads/${path}?token=header.` +
  Buffer.from(JSON.stringify({ exp: expires })).toString("base64url") +
  ".signature";
let validUrl: string;

beforeEach(() => {
  vi.resetAllMocks();
  f.enabled = true;
  validUrl = signedUrl(Math.floor(Date.now() / 1000) + 120);
  f.rpc.mockResolvedValue({
    data: [{ path: "trainer/guide.pdf", deadline: null }],
    error: null,
  });
  f.from.mockReturnValue({ createSignedUrl: f.sign });
  f.sign.mockResolvedValue({
    data: { signedUrl: validUrl },
  });
});

it.each(["view", "download"] as const)(
  "requires the same entitlement for PDF %s before issuing a short link",
  async (disposition) => {
    const request = { ...input, data: { ...input.data, disposition } };
    await expect(issue(request)).resolves.toBe(validUrl);
    expect(f.header).toHaveBeenCalledWith("Cache-Control", "private, no-store");
    expect(f.rpc).toHaveBeenCalledExactlyOnceWith("program_asset_access", {
      p_user: "synthetic-member",
      p_edition: "edition",
      p_asset: "asset",
    });
    expect(f.from).toHaveBeenCalledExactlyOnceWith("program-downloads");
    expect(f.sign).toHaveBeenCalledExactlyOnceWith(
      "trainer/guide.pdf",
      120,
      disposition === "download" ? { download: true } : undefined,
    );

    f.sign.mockClear();
    f.rpc.mockResolvedValue({ data: [], error: null });
    await expect(issue(request)).rejects.toThrow("access denied");
    expect(f.sign).not.toHaveBeenCalled();
  },
);

it("returns no signed link when the delivery gate is closed or access is expired", async () => {
  const request = {
    ...input,
    data: { ...input.data, disposition: "view" as const },
  };
  f.enabled = false;
  await expect(issue(request)).rejects.toThrow("awaits verified setup");
  expect(f.rpc).not.toHaveBeenCalled();

  f.enabled = true;
  f.rpc.mockResolvedValue({
    data: [{ path: "trainer/guide.pdf", deadline: "2000-01-01T00:00:00Z" }],
    error: null,
  });
  await expect(issue(request)).rejects.toThrow("Access expired");
  expect(f.sign).not.toHaveBeenCalled();
});

it("discards time-limited Storage URLs that overrun the entitlement or cannot be verified", async () => {
  const accessEnd = Math.floor(Date.now() / 1000) + 60;
  const request = {
    ...input,
    data: { ...input.data, disposition: "view" as const },
  };
  f.rpc.mockResolvedValue({
    data: [
      {
        path: "trainer/guide.pdf",
        deadline: new Date(accessEnd * 1000).toISOString(),
      },
    ],
    error: null,
  });

  f.sign.mockResolvedValueOnce({
    data: { signedUrl: signedUrl(accessEnd + 1) },
  });
  await expect(issue(request)).rejects.toThrow("Download unavailable");
  f.sign.mockResolvedValueOnce({
    data: {
      signedUrl:
        "https://storage.example/storage/v1/object/sign/program-downloads/trainer/guide.pdf",
    },
  });
  await expect(issue(request)).rejects.toThrow("Download unavailable");
  f.sign.mockResolvedValueOnce({
    data: { signedUrl: signedUrl(accessEnd) },
  });
  await expect(issue(request)).resolves.toBe(signedUrl(accessEnd));

  f.sign.mockClear();
  f.rpc.mockResolvedValue({
    data: [{ path: "trainer/guide.pdf", deadline: "invalid" }],
    error: null,
  });
  await expect(issue(request)).rejects.toThrow("Access expired");
  expect(f.sign).not.toHaveBeenCalled();
});

it("requires database-authorized review access before signing a preview", async () => {
  const preview = previewProgramAsset as unknown as (input: {
    context: { userId: string };
    data: { id: string; owner: string };
  }) => Promise<string>;
  const request = {
    context: { userId: "synthetic-reviewer" },
    data: { id: "asset", owner: "synthetic-reviewer" },
  };
  f.rpc.mockResolvedValue({ data: null, error: null });
  await expect(preview(request)).rejects.toThrow("clean scan");
  expect(f.rpc).toHaveBeenCalledExactlyOnceWith("program_pdf_review_path", {
    p_user: "synthetic-reviewer",
    p_asset: "asset",
  });
  expect(f.sign).not.toHaveBeenCalled();

  f.rpc.mockResolvedValue({ data: "trainer/guide.pdf", error: null });
  await expect(preview(request)).resolves.toBe(validUrl);
  expect(f.sign).toHaveBeenCalledExactlyOnceWith("trainer/guide.pdf", 120, {
    download: false,
  });

  f.sign.mockClear();
  await expect(
    preview({ data: { ...request.data, owner: "trainer" }, context: { userId: "trainer" } }),
  ).resolves.toBe(validUrl);
  expect(f.sign).toHaveBeenCalledExactlyOnceWith("trainer/guide.pdf", 120, {
    download: true,
  });
});

it("rejects a different origin or object even for perpetual access", async () => {
  const request = {
    ...input,
    data: { ...input.data, disposition: "view" as const },
  };
  const expires = Math.floor(Date.now() / 1000) + 120;
  for (const url of [
    signedUrl(expires, "https://elsewhere.invalid"),
    signedUrl(expires, undefined, "trainer/other.pdf"),
  ]) {
    f.sign.mockResolvedValueOnce({ data: { signedUrl: url } });
    await expect(issue(request)).rejects.toThrow("Download unavailable");
  }
});

it("checks a review grant against its exact private PDF and rejects a previous account before authorizing", async () => {
  const preview = previewProgramAsset as unknown as (value: {
    data: { id: string; owner: string }; context: { userId: string };
  }) => Promise<string>;
  const request = { data: { id: "asset", owner: "reviewer" }, context: { userId: "reviewer" } };
  await expect(preview({ ...request, context: { userId: "other" } })).rejects.toThrow("account changed");
  await expect(issue({ data: { ...input.data, owner: "prior", disposition: "download" }, context: input.context }))
    .rejects.toThrow("account changed");
  expect(f.rpc).not.toHaveBeenCalled();
  expect(f.sign).not.toHaveBeenCalled();

  f.rpc.mockResolvedValue({ data: "trainer/guide.pdf", error: null });
  const exp = Math.floor(Date.now() / 1000);
  for (const url of [
    signedUrl(exp + 60, "https://other.invalid"),
    signedUrl(exp + 60, undefined, "trainer/wrong.pdf"),
    signedUrl(exp + 600),
  ]) {
    f.sign.mockResolvedValueOnce({ data: { signedUrl: url } });
    await expect(preview(request)).rejects.toThrow("Private PDF preview unavailable");
  }
  await expect(preview(request)).resolves.toBe(validUrl);
});
