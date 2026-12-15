import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import {
  act,
  cleanup,
  fireEvent,
  render,
  screen,
  waitFor,
} from "@testing-library/react";
import { afterEach, beforeEach, expect, it, vi } from "vitest";

const provider = vi.hoisted(() => ({
  account: "account-a",
  chat: new Map<string, unknown[]>(),
  chatState: "ready",
  refresh: vi.fn(),
  send: vi.fn(),
  writeControl: vi.fn(),
}));
vi.mock("@/lib/community", () => ({
  useUserId: () => provider.account,
  useChat: (me: string, other: string) => ({
    msgs: provider.chat.get(`${me}:${other}`) ?? [],
    isPending: provider.chatState === "loading",
    isError: provider.chatState === "error",
    isFetching: false,
    refresh: provider.refresh,
  }),
}));
vi.mock("@/lib/message-controls", () => ({
  writeMessageControl: provider.writeControl,
}));
vi.mock("./ReportContent", () => ({ ReportContent: () => null }));
vi.mock("@/integrations/supabase/client", () => {
  function request(table: string) {
    let account = "";
    const query = {
      select: () => query,
      eq: (_col: string, filter: string) => {
        account = filter;
        return query;
      },
      or: (filter: string) => {
        account = filter.split(",")[0]!.split(".")[2]!;
        return query;
      },
      order: () => query,
      limit: () => query,
      maybeSingle: async () => ({ data: { name: "Synthetic member" } }),
      abortSignal: async () => ({
        data:
          table === "messages" && account === "account-a"
            ? [
                {
                  sender_id: "trainer-one",
                  recipient_id: account,
                  sender_name: "Trainer One",
                  text: "One contact preview",
                  created_at: "2026-12-04T12:31:00+00:00",
                },
                {
                  sender_id: "trainer-two",
                  recipient_id: account,
                  sender_name: "Trainer Two",
                  text: "Two contact preview",
                  created_at: "2026-12-04T12:30:00+00:00",
                },
              ]
            : [],
        error: null,
      }),
      insert: provider.send,
    };
    return query;
  }
  return { supabase: { from: request, rpc: () => request("contact-names") } };
});

import { TrainerMessages } from "./TrainerMessages";

beforeEach(() => {
  provider.account = "account-a";
  provider.chat.clear();
  provider.chatState = "ready";
  provider.refresh.mockReset();
  provider.send.mockReset();
  provider.writeControl.mockReset().mockResolvedValue(undefined);
});
afterEach(cleanup);

function renderInbox() {
  const client = new QueryClient();
  const view = () => (
    <QueryClientProvider client={client}>
      <TrainerMessages selectedTrainerId="trainer-one" />
    </QueryClientProvider>
  );
  const rendered = render(view());
  return { ...rendered, rerenderInbox: () => rendered.rerender(view()) };
}

it("keeps drafts scoped to the conversation while a send finishes out of order", async () => {
  let finishSend!: (result: { error: null }) => void;
  provider.send.mockImplementationOnce(
    () =>
      new Promise((resolve) => {
        finishSend = resolve;
      }),
  );
  renderInbox();
  const firstContact = await screen.findByRole("button", {
    name: /Trainer One/i,
  });
  const secondContact = await screen.findByRole("button", {
    name: /Trainer Two/i,
  });
  const input = screen.getByRole("textbox", { name: "Message" });
  fireEvent.change(input, { target: { value: "Message for Trainer One" } });
  await waitFor(() =>
    expect(screen.getByRole("button", { name: "Send message" })).toBeEnabled(),
  );
  fireEvent.click(screen.getByRole("button", { name: "Send message" }));
  await waitFor(() => expect(provider.send).toHaveBeenCalledOnce());
  fireEvent.click(secondContact);
  expect(input).toHaveValue("");
  fireEvent.change(input, { target: { value: "Draft for Trainer Two" } });
  await act(async () => finishSend({ error: null }));
  expect(input).toHaveValue("Draft for Trainer Two");
  fireEvent.click(firstContact);
  expect(input).toHaveValue("");
});

it("marks only the latest visible incoming message and clears private previews and drafts on account switch", async () => {
  const observed = "2026-12-04T12:31:00.123456+00:00";
  provider.chat.set("account-a:trainer-one", [
    {
      id: "in",
      sender_id: "trainer-one",
      recipient_id: "account-a",
      created_at: observed,
      sender_name: "Trainer One",
      text: "Private reply for account A",
    },
    {
      id: "out",
      sender_id: "account-a",
      recipient_id: "trainer-one",
      created_at: "2026-12-04T12:32:00+00:00",
      sender_name: "Member",
      text: "Newer outgoing message",
    },
  ]);
  const { rerenderInbox } = renderInbox();
  await screen.findByText("One contact preview");
  expect(screen.getByText("Private reply for account A")).toBeInTheDocument();
  await waitFor(() =>
    expect(provider.writeControl).toHaveBeenCalledExactlyOnceWith(
      "account-a",
      "trainer-one",
      { field: "read_at", value: observed },
    ),
  );
  fireEvent.change(screen.getByRole("textbox", { name: "Message" }), {
    target: { value: "Old account private draft" },
  });
  provider.account = "account-b";
  rerenderInbox();
  expect(screen.queryByText("One contact preview")).not.toBeInTheDocument();
  expect(
    screen.queryByText("Private reply for account A"),
  ).not.toBeInTheDocument();
  expect(screen.getByRole("textbox", { name: "Message" })).toHaveValue("");
});

it("distinguishes thread loading, a recoverable read error, and a confirmed empty conversation", async () => {
  provider.chatState = "loading";
  const view = renderInbox();
  expect(await screen.findByText("Loading conversation…")).toBeVisible();
  expect(screen.getByRole("region", { name: "Trainer conversation" })).toHaveAttribute("aria-busy", "true");
  expect(screen.queryByText(/Ask about one-on-one/)).toBeNull();

  provider.chatState = "error";
  view.rerenderInbox();
  expect(screen.getByRole("alert")).toHaveTextContent("Could not load this conversation.");
  expect(screen.queryByText(/Ask about one-on-one/)).toBeNull();
  fireEvent.click(screen.getByRole("button", { name: "Retry conversation" }));
  expect(provider.refresh).toHaveBeenCalledOnce();

  provider.chatState = "ready";
  view.rerenderInbox();
  expect(screen.getByText(/Ask about one-on-one/)).toBeVisible();
  expect(screen.getByRole("region", { name: "Trainer conversation" })).toHaveAttribute("aria-busy", "false");
  expect(await screen.findByRole("button", { name: /Trainer One/ })).toHaveAttribute("aria-pressed", "true");
});

it("shows a confirmed empty inbox separately from an unselected conversation", async () => {
  provider.account = "account-without-contacts";
  render(<QueryClientProvider client={new QueryClient()}><TrainerMessages /></QueryClientProvider>);
  expect(await screen.findByText("You have no trainer conversations yet.")).toBeVisible();
  expect(screen.queryByText("Loading conversations…")).toBeNull();
  expect(screen.queryByRole("textbox", { name: "Message" })).toBeNull();
});
