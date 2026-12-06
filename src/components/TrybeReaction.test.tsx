import { act, fireEvent, render, screen } from "@testing-library/react";
import { expect, it, vi } from "vitest";
import { TrybeReaction } from "./TrybeReaction";

it("announces the positive reaction state and avoids overlapping writes", async () => {
  let complete!: () => void;
  const toggle = vi
    .fn<() => Promise<void>>()
    .mockImplementationOnce(() => new Promise<void>((resolve) => { complete = resolve; }))
    .mockResolvedValueOnce(undefined);
  const view = render(<TrybeReaction liked={false} count={0} toggle={toggle} />);
  const button = screen.getByRole("button", { name: "Like this post, 0 likes" });
  expect(button).toHaveAttribute("aria-pressed", "false");
  fireEvent.click(button);
  fireEvent.click(button);
  expect(toggle).toHaveBeenCalledTimes(1);
  await act(async () => complete());
  view.rerender(<TrybeReaction liked count={1} toggle={toggle} />);
  const pressed = screen.getByRole("button", { name: "Like this post, 1 like" });
  expect(pressed).toHaveAttribute("aria-pressed", "true");
  await act(async () => { fireEvent.click(pressed); });
  expect(toggle).toHaveBeenCalledTimes(2);
});
