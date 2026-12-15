import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import {
  act,
  cleanup,
  fireEvent,
  render,
  screen,
  waitFor,
} from "@testing-library/react";
import { afterEach, beforeEach, expect, it, vi } from "vitest";

const fixture = vi.hoisted(() => ({
  viewer: "member",
  signed: vi.fn(),
  getUser: vi.fn(),
  fetchProgress: vi.fn(),
  complete: vi.fn(),
  error: vi.fn(),
}));
vi.mock("@/lib/community", () => ({ useUserId: () => fixture.viewer }));
vi.mock("@/integrations/supabase/client", () => ({
  supabase: {
    auth: { getUser: fixture.getUser },
    rpc: fixture.complete,
    from: () => {
      const builder = {
        select: () => builder,
        eq: () => builder,
        abortSignal: fixture.fetchProgress,
      };
      return builder;
    },
  },
}));
vi.mock("@/lib/program-assets.functions", () => ({
  getProgramDownload: fixture.signed,
  registerProgramAsset: vi.fn(),
  previewProgramAsset: vi.fn(),
  reviewProgramAsset: vi.fn(),
}));
vi.mock("sonner", () => ({ toast: { error: fixture.error } }));
import { ProgramDownloads } from "./ProgramDownloads";

const signed = "https://storage.fixture.invalid/protected.pdf?token=synthetic";
const ids = ["first", "second"];

function mount(recordProgress = true) {
  const client = new QueryClient({
    defaultOptions: { queries: { retry: false } },
  });
  const output = vi.fn();
  const ui = (editionId = "edition") => (
    <QueryClientProvider client={client}>
      <ProgramDownloads
        ids={ids}
        editionId={editionId}
        recordProgress={recordProgress}
        onCompletedChange={output}
      />
    </QueryClientProvider>
  );
  const view = render(ui());
  return { ...view, ui, output };
}

beforeEach(() => {
  fixture.viewer = "member";
  fixture.getUser.mockImplementation(async () => ({
    data: { user: { id: fixture.viewer } },
  }));
  fixture.fetchProgress.mockResolvedValue({ data: [], error: null });
  fixture.complete.mockResolvedValue({ error: null });
});
afterEach(() => {
  cleanup();
  vi.resetAllMocks();
  vi.restoreAllMocks();
});

it("opens a newly authorized PDF inline, leaves completion untouched, and closes the preview", async () => {
  fixture.signed.mockResolvedValue(signed);
  mount();
  expect(screen.queryByTitle("Program PDF guide 1")).toBeNull();
  fireEvent.click(screen.getByRole("button", { name: "View guide 1" }));
  expect(await screen.findByTitle("Program PDF guide 1")).toHaveAttribute(
    "src",
    signed,
  );
  expect(screen.getByTitle("Program PDF guide 1")).toHaveAttribute(
    "referrerpolicy",
    "no-referrer",
  );
  expect(
    screen.getByRole("link", { name: "Open PDF in a new tab" }),
  ).toHaveAttribute("rel", "noopener noreferrer");
  expect(fixture.signed).toHaveBeenCalledWith({
    data: { owner: "member", editionId: "edition", assetId: "first", disposition: "view" },
  });
  expect(fixture.complete).not.toHaveBeenCalled();
  expect(screen.getByText(/print it from your device/)).toBeInTheDocument();
  fireEvent.click(screen.getByRole("button", { name: "Close PDF viewer" }));
  expect(screen.queryByTitle("Program PDF guide 1")).toBeNull();
});

it("downloads with a separate attachment authorization and suppresses the referrer", async () => {
  fixture.signed.mockResolvedValue(signed);
  const clicked = vi.fn();
  vi.spyOn(HTMLAnchorElement.prototype, "click").mockImplementation(function (
    this: HTMLAnchorElement,
  ) {
    clicked({
      href: this.href,
      rel: this.rel,
      download: this.hasAttribute("download"),
    });
  });
  mount();
  fireEvent.click(screen.getByRole("button", { name: "Download guide 2" }));
  await waitFor(() =>
    expect(clicked).toHaveBeenCalledWith({
      href: signed,
      rel: "noreferrer",
      download: true,
    }),
  );
  expect(fixture.signed).toHaveBeenCalledWith({
    data: { owner: "member", editionId: "edition", assetId: "second", disposition: "download" },
  });
  expect(
    screen.queryByRole("region", { name: "Private PDF viewer" }),
  ).toBeNull();
});

it("drops a delayed URL when the account or edition changes", async () => {
  const view = mount();
  for (const scope of ["account", "edition"]) {
    let release!: (value: string) => void;
    fixture.signed.mockImplementationOnce(
      () =>
        new Promise((resolve) => {
          release = resolve;
        }),
    );
    fireEvent.click(screen.getByRole("button", { name: "View guide 1" }));
    if (scope === "account") fixture.viewer = "different";
    view.rerender(view.ui(scope === "edition" ? "other-edition" : "edition"));
    await act(async () => release(signed));
    expect(
      screen.queryByRole("region", { name: "Private PDF viewer" }),
    ).toBeNull();
  }
});

it("withholds URLs on entitlement denial, unsafe destinations, or an unobserved account switch", async () => {
  fixture.signed
    .mockRejectedValueOnce(new Error("Purchased file access denied"))
    .mockResolvedValueOnce("javascript:void(0)")
    .mockResolvedValueOnce(signed);
  mount();
  const open = screen.getByRole("button", { name: "View guide 1" });
  for (const message of [
    "Purchased file access denied",
    "Private file location unavailable",
    "Sign in again to open this guide",
  ]) {
    if (message.startsWith("Sign"))
      fixture.getUser.mockResolvedValueOnce({
        data: { user: { id: "changed" } },
      });
    fireEvent.click(open);
    await waitFor(() =>
      expect(fixture.error).toHaveBeenLastCalledWith(message),
    );
    expect(
      screen.queryByRole("region", { name: "Private PDF viewer" }),
    ).toBeNull();
  }
});

it("supports retry and counts only persisted assets for the current edition", async () => {
  fixture.fetchProgress
    .mockResolvedValueOnce({
      data: null,
      error: new Error("Synthetic network failure"),
    })
    .mockResolvedValueOnce({
      data: [{ asset_id: "first" }, { asset_id: "unrelated" }],
      error: null,
    });
  const { output } = mount();
  fireEvent.click(
    await screen.findByRole("button", { name: "Retry guide completion" }),
  );
  await screen.findByRole("heading", {
    name: "Included guides · 1/2 complete",
  });
  const second = screen.getByRole("checkbox", {
    name: "Guide 2 complete (manual/offline)",
  });
  expect(second).not.toBeChecked();
  fireEvent.click(second);
  await screen.findByRole("heading", {
    name: "Included guides · 2/2 complete",
  });
  expect(fixture.complete).toHaveBeenCalledWith("complete_program_download", {
    p_edition: "edition",
    p_asset: "second",
    p_completed: true,
  });
  expect(output).toHaveBeenLastCalledWith(2);
});

it("keeps preview progress read-only while leaving the file authorization boundary intact", async () => {
  fixture.signed.mockResolvedValue(signed);
  mount(false);
  expect(
    screen.getByRole("checkbox", { name: "Guide 1 complete (manual/offline)" }),
  ).toBeDisabled();
  expect(fixture.fetchProgress).not.toHaveBeenCalled();
  fireEvent.click(screen.getByRole("button", { name: "View guide 1" }));
  await screen.findByTitle("Program PDF guide 1");
  expect(fixture.signed).toHaveBeenCalledOnce();
});
