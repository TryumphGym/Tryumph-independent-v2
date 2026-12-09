import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { beforeEach, expect, it, vi } from "vitest";
import { AccountRecordsExport } from "./AccountRecordsExport";

const mock = vi.hoisted(() => ({ rpc: vi.fn(), download: vi.fn() }));
vi.mock("@/integrations/supabase/client", () => ({
  supabase: { rpc: mock.rpc },
}));
vi.mock("@/lib/account-data-download", () => ({
  downloadOwnJson: mock.download,
}));
const cursor = "11111111-1111-4111-8111-111111111111";

beforeEach(() => vi.resetAllMocks());

it("retries the same page, advances only after download, and resets on section change", async () => {
  const load = vi
    .fn()
    .mockResolvedValueOnce({ error: new Error("offline"), data: null })
    .mockResolvedValueOnce({
      data: {
        section: "sent_messages",
        records: [{ text: "Mine" }],
        next_cursor: cursor,
      },
    })
    .mockResolvedValueOnce({
      data: {
        section: "sent_messages",
        records: [{ text: "Next" }],
        next_cursor: null,
      },
    });
  mock.rpc.mockReturnValue({ abortSignal: load });
  render(<AccountRecordsExport owner="member-a" />);
  fireEvent.change(screen.getByLabelText("Record type"), {
    target: { value: "sent_messages" },
  });
  fireEvent.click(screen.getByRole("button", { name: "Download page 1" }));
  await screen.findByRole("alert");
  expect(mock.download).not.toHaveBeenCalled();
  fireEvent.click(screen.getByRole("button", { name: "Download page 1" }));
  await screen.findByRole("button", { name: "Download page 2" });
  fireEvent.click(screen.getByRole("button", { name: "Download page 2" }));
  await screen.findByRole("button", { name: "Start over" });
  expect(mock.rpc.mock.calls.map((call) => call[1])).toEqual([
    { p_account: "member-a", p_section: "sent_messages" },
    { p_account: "member-a", p_section: "sent_messages" },
    { p_account: "member-a", p_section: "sent_messages", p_after: cursor },
  ]);
  fireEvent.change(screen.getByLabelText("Record type"), {
    target: { value: "posts" },
  });
  expect(screen.getByRole("button", { name: "Download page 1" })).toBeEnabled();
});

it("aborts an in-flight export when its account scope unmounts", async () => {
  let signal: AbortSignal | undefined;
  let finish: ((value: unknown) => void) | undefined;
  mock.rpc.mockReturnValue({
    abortSignal: (request: AbortSignal) => {
      signal = request;
      return new Promise((resolve) => {
        finish = resolve;
      });
    },
  });
  const view = render(<AccountRecordsExport key="member-a" owner="member-a" />);
  fireEvent.click(screen.getByRole("button", { name: "Download page 1" }));
  view.rerender(<AccountRecordsExport key="member-b" owner="member-b" />);
  expect(signal?.aborted).toBe(true);
  finish?.({
    data: {
      section: "profile",
      records: [{ name: "Member A" }],
      next_cursor: null,
    },
  });
  await waitFor(() => expect(mock.download).not.toHaveBeenCalled());
});
