// @vitest-environment node
import { beforeEach, expect, it, vi } from "vitest";

const f = vi.hoisted(() => ({
  enabled: true,
  rpc: vi.fn(),
  from: vi.fn(),
  sign: vi.fn(),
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
vi.mock("@/integrations/supabase/auth-middleware", () => ({
  requireSupabaseAuth: {},
}));
vi.mock("./runtime-env.server", () => ({
  runtimeEnv: (name: string) =>
    name === "PROGRAM_DOWNLOADS_VERIFIED" && f.enabled ? "true" : undefined,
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
    editionId: string;
    assetId: string;
    disposition: "view" | "download";
  };
}) => Promise<string>;

const input = {
  context: { userId: "synthetic-member" },
  data: { editionId: "edition", assetId: "asset" },
};

beforeEach(() => {
  vi.resetAllMocks();
  f.enabled = true;
  f.rpc.mockResolvedValue({
    data: [{ path: "trainer/guide.pdf", deadline: null }],
    error: null,
  });
  f.from.mockReturnValue({ createSignedUrl: f.sign });
  f.sign.mockResolvedValue({
    data: { signedUrl: "https://storage.example/signed" },
  });
});

it.each(["view", "download"] as const)(
  "requires the same entitlement for PDF %s before issuing a short link",
  async (disposition) => {
    const request = { ...input, data: { ...input.data, disposition } };
    await expect(issue(request)).resolves.toBe(
      "https://storage.example/signed",
    );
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
  const urlExpiringAt = (exp: number) =>
    "https://storage.example/signed?token=header." +
    Buffer.from(JSON.stringify({ exp })).toString("base64url") +
    ".signature";

  f.sign.mockResolvedValueOnce({
    data: { signedUrl: urlExpiringAt(accessEnd + 1) },
  });
  await expect(issue(request)).rejects.toThrow("Download unavailable");
  await expect(issue(request)).rejects.toThrow("Download unavailable"); // No expiry.
  f.sign.mockResolvedValueOnce({
    data: { signedUrl: urlExpiringAt(accessEnd) },
  });
  await expect(issue(request)).resolves.toBe(urlExpiringAt(accessEnd));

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
    data: { id: string };
  }) => Promise<string>;
  const request = {
    context: { userId: "synthetic-reviewer" },
    data: { id: "asset" },
  };
  f.rpc.mockResolvedValue({ data: null, error: null });
  await expect(preview(request)).rejects.toThrow("clean scan");
  expect(f.rpc).toHaveBeenCalledExactlyOnceWith("program_pdf_review_path", {
    p_user: "synthetic-reviewer",
    p_asset: "asset",
  });
  expect(f.sign).not.toHaveBeenCalled();

  f.rpc.mockResolvedValue({ data: "trainer/guide.pdf", error: null });
  await expect(preview(request)).resolves.toBe(
    "https://storage.example/signed",
  );
  expect(f.sign).toHaveBeenCalledExactlyOnceWith("trainer/guide.pdf", 120, {
    download: false,
  });

  f.sign.mockClear();
  await expect(
    preview({ ...request, context: { userId: "trainer" } }),
  ).resolves.toBe("https://storage.example/signed");
  expect(f.sign).toHaveBeenCalledExactlyOnceWith("trainer/guide.pdf", 120, {
    download: true,
  });
});
