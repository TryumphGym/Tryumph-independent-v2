import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";
import { MemberLiveCompletionMarks } from "./MemberLiveCompletionMarks";

const rpc = vi.hoisted(() => vi.fn());
vi.mock("@/integrations/supabase/client", () => ({ supabase: { rpc } }));
afterEach(() => { cleanup(); rpc.mockReset(); });

it("marks and removes a private live completion without showing it under a different account", async () => {
  const sessionId = "a2180000-0000-4000-8000-000000000010";
  const date = "2026-12-08T12:00:00Z";
  let completed: string | null = null;
  let firstRead = true;
  rpc.mockImplementation((operation: string, args: { p_owner: string; p_complete?: boolean }) => {
    if (operation === "set_my_live_completion") {
      completed = args.p_complete ? date : null;
      return Promise.resolve({ error: null, data: completed });
    }
    return { abortSignal: async () => {
      if (firstRead) {
        firstRead = false;
        return { data: null, error: new Error("offline") };
      }
      return {
        error: null,
        data: args.p_owner === "original-member" ? [{
          session_id: sessionId, title: "Private class entry", starts_at: date, completed_at: completed,
        }] : [],
      };
    } };
  });
  const client = new QueryClient();
  const app = (owner: string) => <QueryClientProvider client={client}>
    <MemberLiveCompletionMarks owner={owner} />
  </QueryClientProvider>;
  const view = render(app("original-member"));
  const open = () => {
    const details = screen.getByText("Live class completion marks").closest("details")!;
    details.open = true;
    fireEvent(details, new Event("toggle"));
  };
  open();
  expect(await screen.findByRole("alert")).toHaveTextContent("Could not load attended classes");
  fireEvent.click(screen.getByRole("button", { name: "Retry classes" }));
  fireEvent.click(await screen.findByRole("button", { name: "Mark complete Private class entry" }));
  expect(await screen.findByText("Completion marked.")).toBeInTheDocument();
  const remove = await screen.findByRole("button", { name: "Remove completion mark for Private class entry" });
  await waitFor(() => expect(remove).toBeEnabled());
  fireEvent.click(remove);
  expect(await screen.findByText("Completion mark removed.")).toBeInTheDocument();
  expect(rpc.mock.calls.filter(([name]) => name === "set_my_live_completion")).toEqual([
    ["set_my_live_completion", { p_owner: "original-member", p_session: sessionId, p_complete: true }],
    ["set_my_live_completion", { p_owner: "original-member", p_session: sessionId, p_complete: false }],
  ]);
  view.rerender(app("other-member"));
  expect(screen.queryByText("Private class entry")).not.toBeInTheDocument();
  open();
  expect(await screen.findByText("No closed classes with recorded attendance on this page.")).toBeInTheDocument();
});
