// @vitest-environment jsdom
import {
  cleanup,
  fireEvent,
  render,
  screen,
} from "@testing-library/react";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { LiveSponsorReport } from "./LiveSponsorReport";
import { getLiveSponsorReport } from "@/lib/live-sponsor-report.functions";

vi.mock("@/lib/live-sponsor-report.functions", () => ({
  getLiveSponsorReport: vi.fn(),
}));

beforeEach(() => vi.clearAllMocks());
afterEach(cleanup);

it("shows trainer delivery separately from unavailable earnings and uses the fixed policy", async () => {
  vi.mocked(getLiveSponsorReport).mockResolvedValue({
    issued: 10,
    impressions: 5,
    completions: 2,
    reconciliation: { receipts: 0, grossCents: 0, feeCents: 0, trainerCents: 0, platformCents: 0 },
    campaigns: [
      {
        id: "a",
        title: "Trainer campaign",
        issued: 10,
        impressions: 5,
        completions: 2,
      },
    ],
  });
  render(<LiveSponsorReport view="trainer" />);
  expect(await screen.findByText("Trainer campaign")).toBeInTheDocument();
  expect(
    screen.getByText("10 assigned · 5 impressions · 2 completed"),
  ).toBeInTheDocument();
  expect(screen.getByText("No verified receipts recorded.")).toBeInTheDocument();
  expect(screen.queryByRole("button", { name: "Save draft" })).toBeNull();
  expect(getLiveSponsorReport).toHaveBeenCalledWith({
    data: { view: "trainer" },
  });
});

it("lets the founder retry and review receipt accounting without payout actions", async () => {
  vi.mocked(getLiveSponsorReport).mockRejectedValueOnce(new Error("internal detail"));
  vi.mocked(getLiveSponsorReport).mockResolvedValueOnce({
    issued: 0, impressions: 0, completions: 0, campaigns: [],
    reconciliation: { receipts: 1, grossCents: 1001, feeCents: 100, trainerCents: 450, platformCents: 451 },
  });
  render(<LiveSponsorReport view="founder" />);
  expect(await screen.findByRole("alert")).toHaveTextContent("could not be loaded");
  fireEvent.click(screen.getByRole("button", { name: "Retry report" }));
  expect(await screen.findByText("$4.50")).toBeVisible();
  expect(screen.getByText("$4.51")).toBeVisible();
  expect(screen.getByText(/does not trigger transfers or payouts/)).toBeVisible();
  expect(screen.queryByRole("spinbutton")).toBeNull();
});
