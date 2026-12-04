import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { expect, it, vi } from "vitest";
import { TrybeReply } from "./TrybeReply";

it("keeps a failed reply, prevents double submission, and clears it after retry", async () => {
  let rejectFirst!: (saved: boolean) => void;
  const send = vi
    .fn<(text: string) => Promise<boolean>>()
    .mockImplementationOnce(
      () =>
        new Promise((resolve) => {
          rejectFirst = resolve;
        }),
    )
    .mockResolvedValueOnce(true);
  render(<TrybeReply send={send} />);
  const field = screen.getByRole("textbox", { name: "Reply to this post" });
  fireEvent.change(field, { target: { value: "  Keep going!  " } });
  fireEvent.click(screen.getByRole("button", { name: "Reply" }));
  fireEvent.submit(field.closest("form")!);
  expect(send).toHaveBeenCalledExactlyOnceWith("Keep going!");
  rejectFirst(false);
  await waitFor(() =>
    expect(screen.getByRole("button", { name: "Reply" })).toBeEnabled(),
  );
  expect(field).toHaveValue("  Keep going!  ");
  fireEvent.click(screen.getByRole("button", { name: "Reply" }));
  await waitFor(() => expect(field).toHaveValue(""));
  expect(send).toHaveBeenCalledTimes(2);
});
