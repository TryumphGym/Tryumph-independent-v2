import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { beforeEach, expect, it, vi } from "vitest";
import {
  CoachingFeedbackComposer,
  CoachingFeedbackInbox,
} from "./CoachingFeedback";

const f = vi.hoisted(() => ({ send: vi.fn(), inbox: vi.fn() }));
vi.mock("@/integrations/supabase/client", () => ({
  supabase: {
    rpc: (method: string, payload?: unknown) => {
      if (method === "send_coaching_feedback") return f.send(payload);
      if (method === "coaching_feedback_inbox") {
        return { abortSignal: () => f.inbox() };
      }
      throw new Error("Unexpected fixture method");
    },
  },
}));

beforeEach(() => {
  f.send.mockReset();
  f.inbox.mockReset();
});

it("reuses the request ID after an ambiguous send and clears the note after success", async () => {
  f.send
    .mockResolvedValueOnce({ error: new Error("connection lost") })
    .mockResolvedValueOnce({ error: null });
  const client = new QueryClient();
  render(
    <QueryClientProvider client={client}>
      <CoachingFeedbackComposer memberId="member-a" />
    </QueryClientProvider>,
  );
  const details = screen
    .getByText("Send coaching feedback")
    .closest("details")!;
  details.open = true;
  fireEvent(details, new Event("toggle"));
  const text = screen.getByLabelText("Private note");
  fireEvent.change(text, { target: { value: "Take a rest day when needed." } });
  fireEvent.click(screen.getByRole("button", { name: "Send to member" }));
  await waitFor(() => expect(f.send).toHaveBeenCalledTimes(1));
  await waitFor(() =>
    expect(
      screen.getByRole("button", { name: "Send to member" }),
    ).toBeEnabled(),
  );
  expect(text).toHaveValue("Take a rest day when needed.");
  fireEvent.click(screen.getByRole("button", { name: "Send to member" }));
  await waitFor(() => expect(text).toHaveValue(""));
  expect(f.send.mock.calls[1]).toEqual(f.send.mock.calls[0]);
});

it("clears a previous account's notes immediately when the account changes", async () => {
  f.inbox
    .mockResolvedValueOnce({
      data: [
        {
          id: "note-a",
          trainer_name: "Coach",
          kind: "goal",
          body: "Private feedback for A",
          created_at: "2026-12-05T12:00:00Z",
        },
      ],
      error: null,
    })
    .mockResolvedValueOnce({ data: [], error: null });
  const client = new QueryClient();
  const inbox = (userId: string) => (
    <QueryClientProvider client={client}>
      <CoachingFeedbackInbox userId={userId} />
    </QueryClientProvider>
  );
  const { rerender } = render(inbox("member-a"));
  expect(await screen.findByText("Private feedback for A")).toBeVisible();
  rerender(inbox("member-b"));
  expect(screen.queryByText("Private feedback for A")).not.toBeInTheDocument();
  expect(await screen.findByText("No coaching feedback yet.")).toBeVisible();
});
