// @vitest-environment jsdom
import {
  act,
  cleanup,
  fireEvent,
  render,
  screen,
} from "@testing-library/react";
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
  vi.unstubAllGlobals();
  vi.useRealTimers();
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

it("records a visible image impression and cancels completion when the break ends early", async () => {
  vi.useFakeTimers();
  let visibility: IntersectionObserverCallback | undefined;
  vi.stubGlobal(
    "IntersectionObserver",
    class {
      constructor(callback: IntersectionObserverCallback) {
        visibility = callback;
      }
      observe() {}
      disconnect() {}
    },
  );
  sponsor.issue.mockResolvedValue({
    id: "slot",
    title: "Visible sponsor",
    url: "https://example.invalid/creative",
    kind: "image",
    durationSeconds: 5,
    expiresAt: new Date(Date.now() + 20_000).toISOString(),
  });
  sponsor.record.mockResolvedValue(true);
  const renderable = render(<LiveWaterBreakSponsor {...placement} />);
  await act(async () => {});
  fireEvent.load(screen.getByRole("img", { name: "Visible sponsor" }));
  act(() =>
    visibility?.(
      [{ intersectionRatio: 1 } as IntersectionObserverEntry],
      {} as IntersectionObserver,
    ),
  );
  await act(async () => {
    await vi.advanceTimersByTimeAsync(2_200);
  });
  expect(sponsor.record).toHaveBeenCalledOnce();
  expect(sponsor.record).toHaveBeenCalledWith(
    expect.objectContaining({
      data: expect.objectContaining({ event: "impression", slotId: "slot" }),
    }),
  );
  renderable.unmount();
  await act(async () => {
    await vi.advanceTimersByTimeAsync(5_000);
  });
  expect(sponsor.record).toHaveBeenCalledOnce();
});
