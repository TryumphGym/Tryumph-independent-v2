import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { act, cleanup, renderHook, waitFor } from "@testing-library/react";
import type { ReactNode } from "react";
import { afterEach, expect, it, vi } from "vitest";

const provider = vi.hoisted(() => ({
  requests: [] as {
    resource: string;
    scope: string;
    signal: AbortSignal | undefined;
    respond: (value: { data: unknown; error: unknown }) => void;
  }[],
  session: vi.fn(),
  authChange: undefined as
    ((event: string, session: unknown) => void) | undefined,
}));

vi.mock("@/integrations/supabase/client", () => {
  function request(resource: string) {
    let scope = "";
    let pending: Promise<{ data: unknown; error: unknown }>;
    const builder = {
      select: () => builder,
      eq: (column: string, value: string) => {
        if (column === "user_id") scope = value;
        return builder;
      },
      or: (value: string) => {
        scope = value;
        return builder;
      },
      in: (_column: string, values: string[]) => {
        scope = values.join(",");
        return builder;
      },
      gte: () => builder,
      order: () => builder,
      abortSignal: (signal?: AbortSignal) => {
        pending = new Promise((respond) =>
          provider.requests.push({ resource, scope, signal, respond }),
        );
        return builder;
      },
      then: (resolve: (value: unknown) => unknown) => pending.then(resolve),
    };
    return builder;
  }
  const channel = {
    on: () => channel,
    subscribe: () => channel,
  };
  return {
    supabase: {
      from: request,
      rpc: request,
      channel: () => channel,
      removeChannel: vi.fn(),
      auth: {
        getSession: provider.session,
        onAuthStateChange: (fn: typeof provider.authChange) => {
          provider.authChange = fn;
          return { data: { subscription: { unsubscribe: vi.fn() } } };
        },
      },
    },
  };
});

import {
  useChat,
  useFriendRequests,
  useFriends,
  usePartnerAlerts,
  useUserId,
} from "./community";
import { longestStreak, streak } from "./store";

function createWrapper() {
  const client = new QueryClient({
    defaultOptions: { queries: { retry: false } },
  });
  return ({ children }: { children: ReactNode }) => (
    <QueryClientProvider client={client}>{children}</QueryClientProvider>
  );
}
async function requestFor(resource: string, scope: string, index = 0) {
  await waitFor(() =>
    expect(
      provider.requests.filter(
        (r) => r.resource === resource && r.scope.includes(scope),
      ).length,
    ).toBeGreaterThan(index),
  );
  return provider.requests.filter(
    (r) => r.resource === resource && r.scope.includes(scope),
  )[index]!;
}
function respond(
  request: Awaited<ReturnType<typeof requestFor>>,
  data: unknown,
) {
  act(() => request.respond({ data, error: null }));
}
afterEach(() => {
  cleanup();
  provider.requests.length = 0;
  provider.session.mockReset();
  provider.authChange = undefined;
});

it("does not restore an outdated session after a sign-out auth event", async () => {
  let resolveSession: (result: unknown) => void = () => {};
  provider.session.mockReturnValue(
    new Promise((resolve) => {
      resolveSession = resolve;
    }),
  );
  const { result } = renderHook(() => useUserId());
  act(() => provider.authChange?.("SIGNED_IN", { user: { id: "current" } }));
  expect(result.current).toBe("current");
  act(() => provider.authChange?.("SIGNED_OUT", null));
  await act(async () =>
    resolveSession({ data: { session: { user: { id: "old" } } } }),
  );
  expect(result.current).toBeNull();
});

it("hides old friendships and requests immediately and ignores their late refresh", async () => {
  const { result, rerender } = renderHook(
    ({ account }: { account: string | null }) => ({
      friends: useFriends(account),
      requests: useFriendRequests(account),
    }),
    {
      initialProps: { account: "member-one" } as { account: string | null },
      wrapper: createWrapper(),
    },
  );
  const friend = {
    friend_id: "friend-one",
    friend_name: "Private Name",
    partner: true,
  };
  const incoming = {
    requester_id: "requester-one",
    recipient_id: "member-one",
    requester_name: "Private Request",
    recipient_name: "Member One",
  };
  respond(await requestFor("friendships", "member-one"), [friend]);
  respond(await requestFor("friend_requests", "member-one"), [incoming]);
  await waitFor(() => expect(result.current.friends.friends).toEqual([friend]));
  expect(result.current.requests.incoming).toEqual([incoming]);

  act(() => {
    void result.current.friends.reload();
    void result.current.requests.reload();
  });
  const lateFriends = await requestFor("friendships", "member-one", 1);
  const lateRequests = await requestFor("friend_requests", "member-one", 1);
  rerender({ account: "member-two" });
  expect(result.current.friends.friends).toEqual([]);
  expect(result.current.requests.incoming).toEqual([]);
  expect(lateFriends.signal?.aborted).toBe(true);
  expect(lateRequests.signal?.aborted).toBe(true);

  const currentFriend = { ...friend, friend_id: "friend-two" };
  respond(await requestFor("friendships", "member-two"), [currentFriend]);
  respond(await requestFor("friend_requests", "member-two"), []);
  respond(lateFriends, [friend]);
  respond(lateRequests, [incoming]);
  await waitFor(() =>
    expect(result.current.friends.friends).toEqual([currentFriend]),
  );
  expect(result.current.requests.incoming).toEqual([]);
  rerender({ account: null });
  expect(result.current.friends.friends).toEqual([]);
});

it("clears messages immediately when a different friend or account is selected", async () => {
  const { result, rerender } = renderHook(
    ({ account, recipient }: { account: string; recipient: string }) =>
      useChat(account, recipient),
    {
      initialProps: { account: "member-one", recipient: "friend-one" },
      wrapper: createWrapper(),
    },
  );
  respond(await requestFor("messages", "friend-one"), [
    { id: "private-first-chat" },
  ]);
  await waitFor(() =>
    expect(result.current.msgs).toEqual([{ id: "private-first-chat" }]),
  );
  rerender({ account: "member-one", recipient: "friend-two" });
  expect(result.current.msgs).toEqual([]);
  respond(await requestFor("messages", "friend-two"), [
    { id: "private-second-chat" },
  ]);
  await waitFor(() =>
    expect(result.current.msgs).toEqual([{ id: "private-second-chat" }]),
  );
  rerender({ account: "member-two", recipient: "friend-two" });
  expect(result.current.msgs).toEqual([]);
});

it("exposes conversation failure and retries only the selected account and recipient", async () => {
  const { result, rerender } = renderHook(
    ({ account }: { account: string }) => useChat(account, "friend-one"),
    { initialProps: { account: "member-one" }, wrapper: createWrapper() },
  );
  const failed = await requestFor("messages", "member-one");
  expect(result.current.isPending).toBe(true);
  act(() => failed.respond({ data: null, error: new Error("network unavailable") }));
  await waitFor(() => expect(result.current.isError).toBe(true));
  act(() => { void result.current.refresh(); });
  const retry = await requestFor("messages", "member-one", 1);
  rerender({ account: "member-two" });
  expect(retry.signal?.aborted).toBe(true);
  expect(result.current.isPending).toBe(true);
  expect(result.current.isError).toBe(false);
  respond(retry, [{ id: "old-private-message" }]);
  respond(await requestFor("messages", "member-two"), []);
  await waitFor(() => expect(result.current.isPending).toBe(false));
  expect(result.current.msgs).toEqual([]);
});

it("hides old partner class alerts on revocation and filters partner IDs before loading sessions", async () => {
  const { result, rerender } = renderHook(
    ({ partners }) => usePartnerAlerts("member-one", partners),
    { initialProps: { partners: "allowed" }, wrapper: createWrapper() },
  );
  respond(await requestFor("partner_reservations", ""), [
    {
      friend_id: "allowed",
      friend_name: "Current partner",
      reservations: ["current-session"],
    },
    {
      friend_id: "other",
      friend_name: "Other account",
      reservations: ["hidden-session"],
    },
  ]);
  respond(await requestFor("live_sessions", "current-session"), [
    {
      id: "current-session",
      title: "Class",
      starts_at: "2026-12-31T12:00:00Z",
    },
  ]);
  await waitFor(() =>
    expect(result.current).toMatchObject([
      { name: "Current partner", title: "Class" },
    ]),
  );
  expect(
    provider.requests.some((r) => r.scope.includes("hidden-session")),
  ).toBe(false);
  rerender({ partners: "" });
  expect(result.current).toEqual([]);
});

it("computes the show-up streak by distinct local calendar days with one day to return", () => {
  const dates = ["2028-02-28", "2028-02-29", "2028-02-29", "2028-03-01"];
  expect(streak(dates, new Date(2028, 2, 1, 23, 59))).toBe(3);
  expect(streak(dates, new Date(2028, 2, 2, 23, 59))).toBe(3);
  expect(streak(dates, new Date(2028, 2, 3))).toBe(0);
  expect(streak(["2028-03-04", "2028-03-01"], new Date(2028, 2, 4))).toBe(1);
});

it("keeps the longest show-up streak across inactive days, leap days and DST", () => {
  expect(longestStreak([])).toBe(0);
  expect(
    longestStreak([
      "2028-03-11",
      "2028-02-29",
      "2028-03-13",
      "2028-02-28",
      "2028-03-01",
      "2028-03-12",
      "2028-03-01",
      "2028-03-04",
      "2028-03-02",
      "2028-02-30",
      "invalid",
    ]),
  ).toBe(4);
});
