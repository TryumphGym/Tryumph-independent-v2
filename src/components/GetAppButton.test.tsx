// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, expect, it } from "vitest";
import { GetAppButton } from "./GetAppButton";

afterEach(cleanup);

it("opens a named modal containing both browser installation instructions", () => {
  render(<GetAppButton />);
  fireEvent.click(screen.getByRole("button", { name: "Get the App" }));
  const dialog = screen.getByRole("dialog", { name: "Get the Tryumph app" });
  expect(dialog.textContent).toContain("iPhone (Safari)");
  expect(dialog.textContent).toContain("Android (Chrome)");
});

it("dismisses on Escape and restores focus to the trigger", async () => {
  render(<GetAppButton />);
  const trigger = screen.getByRole("button", { name: "Get the App" });
  fireEvent.click(trigger);
  const dialog = screen.getByRole("dialog", { name: "Get the Tryumph app" });
  fireEvent.keyDown(dialog, { key: "Escape" });
  await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
  await waitFor(() => expect(document.activeElement).toBe(trigger));
});
