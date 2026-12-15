import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import {
  cleanup,
  fireEvent,
  render,
  screen,
  waitFor,
  within,
} from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";

const fixture = vi.hoisted(() => ({
  preview: vi.fn(),
  review: vi.fn(),
  rpc: vi.fn(),
}));
vi.mock("@/integrations/supabase/client", () => ({
  supabase: { rpc: fixture.rpc },
}));
vi.mock("@/lib/community", () => ({ useUserId: () => "reviewer" }));
vi.mock("@/lib/program-assets.functions", () => ({
  getProgramDownload: vi.fn(),
  registerProgramAsset: vi.fn(),
  previewProgramAsset: fixture.preview,
  reviewProgramAsset: fixture.review,
}));

import { ProgramAssetAdmin } from "./ProgramDownloads";

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
  vi.clearAllMocks();
});

it("withholds preview and approval for quarantined PDFs and opens a clean preview from the user gesture", async () => {
  fixture.rpc.mockReturnValue({
    abortSignal: async () => ({
      data: [
        {
          asset_id: "held",
          trainer_id: "coach",
          title: "Held guide",
          review_status: "pending",
          scan_status: "awaiting_scan",
        },
        {
          asset_id: "ready",
          trainer_id: "coach",
          title: "Clean guide",
          review_status: "pending",
          scan_status: "ready_for_review",
        },
      ],
      error: null,
    }),
  });
  let completePreview: (url: string) => void = () => {};
  fixture.preview.mockImplementationOnce(
    () =>
      new Promise((resolve) => {
        completePreview = resolve;
      }),
  );
  const tab = {
    opener: window,
    location: { replace: vi.fn() },
    close: vi.fn(),
  };
  const open = vi
    .spyOn(window, "open")
    .mockReturnValue(tab as unknown as Window);
  render(
    <QueryClientProvider client={new QueryClient()}>
      <ProgramAssetAdmin />
    </QueryClientProvider>,
  );
  const held = within(
    (await screen.findByText("Quarantined · awaiting scan")).parentElement!,
  );
  expect(
    held.getByRole("button", { name: "Review private PDF" }),
  ).toBeDisabled();
  expect(
    held.getByRole("button", { name: "Approve reviewed file" }),
  ).toBeDisabled();
  const clean = within(
    screen.getByText("Clean scan · ready for independent review")
      .parentElement!,
  );
  expect(
    clean.getByRole("button", { name: "Approve reviewed file" }),
  ).toBeEnabled();
  fireEvent.click(clean.getByRole("button", { name: "Review private PDF" }));
  expect(open).toHaveBeenCalledOnce();
  expect(tab.opener).toBeNull();
  expect(tab.location.replace).not.toHaveBeenCalled();
  expect(fixture.preview).toHaveBeenCalledWith({ data: { id: "ready", owner: "reviewer" } });
  completePreview("https://storage.example/signed");
  await waitFor(() =>
    expect(tab.location.replace).toHaveBeenCalledWith(
      "https://storage.example/signed",
    ),
  );
  expect(fixture.review).not.toHaveBeenCalled();
});
