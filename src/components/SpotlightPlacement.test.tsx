import type { ReactNode } from "react";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { beforeEach, expect, it, vi } from "vitest";
import {
  SpotlightCampaignDelivery,
  SpotlightDirectoryPlacement,
} from "./SpotlightPlacement";

const api = vi.hoisted(() => ({
  get: vi.fn(),
  record: vi.fn(),
  report: vi.fn(),
  save: vi.fn(),
}));
vi.mock("@/lib/spotlight-placement.functions", () => ({
  getSpotlightPlacement: api.get,
  recordSpotlightDelivery: api.record,
  getSpotlightPlacementReport: api.report,
  saveSpotlightPlacement: api.save,
}));
vi.mock("@tanstack/react-router", () => ({
  Link: ({
    children,
    onClick,
  }: {
    children: ReactNode;
    onClick: () => void;
  }) => (
    <button type="button" onClick={onClick}>
      {children}
    </button>
  ),
}));
beforeEach(() => {
  vi.resetAllMocks();
  api.get.mockResolvedValue(null);
  api.record.mockResolvedValue(true);
  api.report.mockResolvedValue(null);
  api.save.mockResolvedValue(true);
});

it("keeps the directory placement absent when gated and discloses an eligible placement before click tracking", async () => {
  const first = render(<SpotlightDirectoryPlacement owner="account" />);
  await waitFor(() => expect(api.get).toHaveBeenCalledOnce());
  expect(
    screen.queryByRole("complementary", { name: "Sponsored Spotlight" }),
  ).not.toBeInTheDocument();
  expect(api.record).not.toHaveBeenCalled();
  first.unmount();
  api.get.mockResolvedValue({
    id: "offer",
    title: "Fixture program",
    type: "program",
    targetId: "program",
    expiresAt: new Date(Date.now() + 60_000).toISOString(),
  });
  render(<SpotlightDirectoryPlacement owner="account" />);
  expect(
    await screen.findByRole("complementary", { name: "Sponsored Spotlight" }),
  ).toHaveTextContent("Sponsored");
  fireEvent.click(screen.getByRole("button", { name: "Fixture program" }));
  expect(api.record).toHaveBeenCalledExactlyOnceWith({
    data: { owner: "account", slotId: "offer", event: "click" },
  });
});

it("saves a founder schedule tied to the exact reviewed draft and renders measured delivery", async () => {
  api.report.mockResolvedValue({
    startsAt: "2026-12-09T10:00:00Z",
    endsAt: "2026-12-10T10:00:00Z",
    limit: 40,
    enabled: true,
    issued: 6,
    impressions: 4,
    clicks: 2,
    enrollments: 1,
    verifiedEntries: 0,
  });
  render(
    <SpotlightCampaignDelivery
      owner="founder"
      campaignId="draft"
      reviewedAt="2026-12-08T12:00:00Z"
      founder
      eligible
    />,
  );
  expect(
    await screen.findByText(/6 offers · 4 visible impressions · 2 opens/),
  ).toBeVisible();
  fireEvent.click(
    screen.getByRole("button", { name: "Save complimentary placement schedule" }),
  );
  await waitFor(() =>
    expect(api.save).toHaveBeenCalledExactlyOnceWith({
      data: {
        owner: "founder",
        campaignId: "draft",
        reviewedAt: "2026-12-08T12:00:00Z",
        startsAt: "2026-12-09T10:00:00.000Z",
        endsAt: "2026-12-10T10:00:00.000Z",
        limit: 40,
        enabled: true,
      },
    }),
  );
});
