import { fireEvent, render, screen } from "@testing-library/react";
import { expect, it, vi } from "vitest";
import { AdminQueueStatus } from "./AdminQueueStatus";

it("distinguishes loading, failed reads, and an actual empty queue", () => {
  const retry = vi.fn();
  const props = {
    label: "certifications",
    retry,
    children: "No certifications submitted yet.",
  };
  const view = render(<AdminQueueStatus {...props} state="loading" />);
  expect(screen.getByRole("status")).toHaveTextContent(
    "Loading certifications",
  );
  view.rerender(<AdminQueueStatus {...props} state="error" />);
  expect(screen.getByRole("alert")).toHaveTextContent(
    "Could not load certifications",
  );
  expect(screen.queryByText(props.children)).toBeNull();
  fireEvent.click(screen.getByRole("button", { name: "Retry certifications" }));
  expect(retry).toHaveBeenCalledOnce();
  view.rerender(<AdminQueueStatus {...props} state="ready" />);
  expect(screen.getByText(props.children)).toBeVisible();
});
