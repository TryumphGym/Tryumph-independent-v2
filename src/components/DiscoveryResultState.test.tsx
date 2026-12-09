import { act, fireEvent, render, screen } from "@testing-library/react";
import { expect, it, vi } from "vitest";
import { DiscoveryResultState } from "./DiscoveryResultState";

it("announces errors, loading and empty results and restores keyboard focus after retry", () => {
  const retry = vi.fn();
  const reset = vi.fn();
  const props = {
    label: "Results",
    pending: false,
    error: true,
    count: 0,
    loadingText: "Loading",
    errorText: "Unavailable",
    emptyText: "Nothing matched",
    resultText: "Matches",
    retryLabel: "Retry",
    onRetry: retry,
    onReset: reset,
  };
  const view = render(<DiscoveryResultState {...props} />);
  expect(screen.getByRole("alert")).toHaveTextContent("Unavailable");
  const button = screen.getByRole("button", { name: "Retry" });
  act(() => button.focus());
  fireEvent.click(button);
  expect(retry).toHaveBeenCalledOnce();
  view.rerender(<DiscoveryResultState {...props} pending error={false} />);
  expect(screen.getByRole("status")).toHaveTextContent("Loading");
  view.rerender(<DiscoveryResultState {...props} error={false} />);
  expect(screen.getByRole("status")).toHaveTextContent("Nothing matched");
  expect(screen.getByRole("heading", { name: "Results" })).toHaveFocus();
  fireEvent.click(screen.getByRole("button", { name: "Reset filters" }));
  expect(reset).toHaveBeenCalledOnce();
});
