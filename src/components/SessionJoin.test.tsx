import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import type { PropsWithChildren } from "react";
import { afterEach, expect, it, vi } from "vitest";
import { SessionJoinButton } from "./SessionJoin";

vi.mock("@tanstack/react-router", () => ({
  ClientOnly: ({ children }: PropsWithChildren) => children,
}));
vi.mock("./LiveRoom", () => ({
  default: ({ onLeave }: { onLeave: () => void }) => <button type="button" onClick={onLeave}>Leave fixture room</button>,
}));
afterEach(cleanup);

it("opens a labelled private session dialog, isolates background controls and restores focus on leave", async () => {
  const central = new Date().toLocaleString("sv-SE", { timeZone: "America/Chicago", hour12: false });
  const date = central.slice(0, 10);
  const time = central.slice(11, 16);
  render(<><button type="button">Background action</button>
    <SessionJoinButton trainerId="trainer-fixture" date={date} time={time}
      title="Private coaching session" hostName="Fixture trainer" /></>);
  const join = screen.getByRole("button", { name: "Join video session" });
  join.focus();
  fireEvent.click(join);
  const dialog = screen.getByRole("dialog", { name: "Private coaching session" });
  expect(dialog).toBeVisible();
  expect(screen.queryByRole("button", { name: "Background action" })).toBeNull();
  fireEvent.click(await screen.findByRole("button", { name: "Leave fixture room" }));
  await waitFor(() => expect(join).toHaveFocus());
  expect(screen.getByRole("button", { name: "Background action" })).toBeVisible();
});
