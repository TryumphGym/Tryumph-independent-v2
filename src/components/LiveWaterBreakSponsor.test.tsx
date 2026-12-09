// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";
import { LiveWaterBreakSponsor } from "./LiveWaterBreakSponsor";

const sponsor = vi.hoisted(() => ({ issue: vi.fn(), record: vi.fn() }));
vi.mock("@tanstack/react-start", () => ({ useServerFn: (fn: unknown) => fn }));
vi.mock("@/lib/live-water-break-sponsorship.functions", () => ({
  getLiveBreakSponsor: sponsor.issue,
  recordLiveBreakSponsor: sponsor.record,
}));

const placement = {
  sessionId: "session",
  breakId: "break",
  remainingSeconds: 40,
};

afterEach(() => {
  cleanup();
  vi.resetAllMocks();
});

it("falls back to an uninterrupted classroom when inventory is unavailable", async () => {
  sponsor.issue.mockRejectedValue(new Error("unavailable"));
  render(
    <>
      <p>Classroom</p>
      <LiveWaterBreakSponsor {...placement} />
    </>,
  );
  await vi.waitFor(() => expect(sponsor.issue).toHaveBeenCalledOnce());
  expect(screen.getByText("Classroom")).toBeVisible();
  expect(screen.queryByLabelText("Sponsored content")).toBeNull();
  expect(sponsor.record).not.toHaveBeenCalled();
});

it("removes failed creative without recording a view or refetching on countdown ticks", async () => {
  sponsor.issue.mockResolvedValue({
    id: "slot",
    title: "Synthetic sponsor",
    url: "https://example.invalid/creative",
    kind: "image",
    durationSeconds: 5,
    expiresAt: new Date(Date.now() + 20_000).toISOString(),
  });
  const { rerender } = render(<LiveWaterBreakSponsor {...placement} />);
  const asset = await screen.findByRole("img", { name: "Synthetic sponsor" });
  expect(screen.getByText("Sponsored content")).toBeVisible();
  rerender(<LiveWaterBreakSponsor {...placement} remainingSeconds={39} />);
  fireEvent.error(asset);
  expect(screen.queryByLabelText("Sponsored content")).toBeNull();
  expect(sponsor.issue).toHaveBeenCalledOnce();
  expect(sponsor.record).not.toHaveBeenCalled();
});
