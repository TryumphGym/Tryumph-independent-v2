// @vitest-environment jsdom
import {
  cleanup,
  fireEvent,
  render,
  screen,
  within,
} from "@testing-library/react";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { LiveSponsorReport } from "./LiveSponsorReport";
import {
  getLiveSponsorReport,
  saveLiveSponsorDraftShare,
} from "@/lib/live-sponsor-report.functions";

vi.mock("@/lib/live-sponsor-report.functions", () => ({
  getLiveSponsorReport: vi.fn(),
  saveLiveSponsorDraftShare: vi.fn(),
}));

beforeEach(() => vi.clearAllMocks());
afterEach(cleanup);

it("shows trainer delivery separately from unavailable earnings and hides policy editing", async () => {
  vi.mocked(getLiveSponsorReport).mockResolvedValue({
    issued: 10,
    impressions: 5,
    completions: 2,
    trainerShareBps: null,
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
  expect(screen.getByText(/earnings are unavailable/)).toBeInTheDocument();
  expect(screen.queryByRole("button", { name: "Save draft" })).toBeNull();
  expect(getLiveSponsorReport).toHaveBeenCalledWith({
    data: { view: "trainer" },
  });
});

it("lets the founder retry and save the draft without implying settlement", async () => {
  vi.mocked(getLiveSponsorReport).mockRejectedValueOnce(
    new Error("internal detail"),
  );
  vi.mocked(getLiveSponsorReport).mockResolvedValueOnce({
    issued: 0,
    impressions: 0,
    completions: 0,
    campaigns: [],
    trainerShareBps: 5000,
  });
  vi.mocked(saveLiveSponsorDraftShare).mockResolvedValue({
    trainerShareBps: 4525,
  });
  render(<LiveSponsorReport view="founder" />);
  expect(await screen.findByRole("alert")).toHaveTextContent(
    "could not be loaded",
  );
  fireEvent.click(screen.getByRole("button", { name: "Retry report" }));
  const input = await screen.findByRole("spinbutton", {
    name: "Trainer share (%)",
  });
  expect(input).toHaveValue(50);
  fireEvent.change(input, { target: { value: "45.25" } });
  fireEvent.submit(
    screen.getByRole("button", { name: "Save draft" }).closest("form")!,
  );
  expect(
    within(await screen.findByRole("status")).getByText("Draft saved."),
  ).toBeInTheDocument();
  expect(saveLiveSponsorDraftShare).toHaveBeenCalledWith({
    data: { trainerShareBps: 4525 },
  });
  expect(screen.getByText(/settlement is disabled/)).toBeInTheDocument();
});
