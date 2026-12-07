import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { fireEvent, render, screen } from "@testing-library/react";
import { expect, it, vi } from "vitest";
import { CoachingRelationships } from "./CoachingRelationships";

const f = vi.hoisted(() => ({ lookup: vi.fn(), rpc:vi.fn() }));

vi.mock("@/integrations/supabase/client", () => ({
  supabase: {
    rpc: (name:string,args:unknown) => {f.rpc(name,args);return { abortSignal: async () => ({ data: [], error: null }) };},
    from: () => {
      let memberId = "";
      const builder = {
        select: () => builder,
        eq: (_name: string, id: string) => {
          memberId = id;
          return builder;
        },
        order: () => builder,
        limit: () => builder,
        abortSignal: () => f.lookup(memberId),
      };
      return builder;
    },
  },
}));

it("loads recent access only when requested and clears it when the account changes", async () => {
  f.lookup.mockImplementation(async (memberId: string) => ({
    data:
      memberId === "member-a"
        ? [{ id: "view", scope: "goal", accessed_at: "2026-12-04T12:00:00Z" }]
        : [],
    error: null,
  }));
  const client = new QueryClient();
  const renderFor = (userId: string) => (
    <QueryClientProvider client={client}>
      <CoachingRelationships userId={userId} />
    </QueryClientProvider>
  );
  const { rerender } = render(renderFor("member-a"));
  expect(f.lookup).not.toHaveBeenCalled();
  const details = screen
    .getByText("Coaching access history")
    .closest("details")!;
  details.open = true;
  fireEvent(details, new Event("toggle"));
  expect(
    await screen.findByText(/Current fitness goal viewed on/),
  ).toBeVisible();
  expect(f.lookup).toHaveBeenCalledExactlyOnceWith("member-a");
  expect(f.rpc).toHaveBeenCalledWith("list_coaching_permissions_for_account",{p_owner:"member-a"});
  rerender(renderFor("member-b"));
  expect(
    screen.queryByText(/Current fitness goal viewed on/),
  ).not.toBeInTheDocument();
  expect(f.lookup).not.toHaveBeenCalledWith("member-b");
  expect(f.rpc).toHaveBeenCalledWith("list_coaching_permissions_for_account",{p_owner:"member-b"});
});
