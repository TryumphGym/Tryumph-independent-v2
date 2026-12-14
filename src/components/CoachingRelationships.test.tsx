import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { fireEvent, render, screen } from "@testing-library/react";
import { expect, it, vi } from "vitest";
import { CoachingRelationships } from "./CoachingRelationships";

const f = vi.hoisted(() => ({ lookup: vi.fn(), rpc:vi.fn(), reply:vi.fn() }));

vi.mock("@/integrations/supabase/client", () => ({
  supabase: {
    rpc: (name:string,args:unknown) => {
      f.rpc(name,args);
      const result = Promise.resolve(f.reply(name) ?? {data:[],error:null});
      return Object.assign(result,{abortSignal: () => result});
    },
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

it("renders only the consented core measurements and clears them on account switch", async () => {
  f.reply.mockImplementation((name: string) => ({
    error: null,
    data: name==="coaching_progress_for_account" ?
      {core:[{observed_on:"2026-01-01",above_cm:1.2,at_cm:null,below_cm:0,notes:"Private observation text"}]} :
      [{ other_id:"member-a", other_name:"Member fixture", state:"active", shared_scopes:["core_observations"] }],
  }));
  const client = new QueryClient();
  const tree = (userId: string) => (
    <QueryClientProvider client={client}><CoachingRelationships trainer userId={userId} /></QueryClientProvider>
  );
  try {
    const view = render(tree("coach-a"));
    const control = await screen.findByRole("button",{name:/view diastasis recti measurements and dates only/i});
    fireEvent.click(control);
    expect(await screen.findByText(/above: 1.2 cm/i)).toBeInTheDocument();
    expect(screen.queryByText("Private observation text")).toBeNull();
    expect(f.rpc).toHaveBeenCalledWith("coaching_progress_for_account",{
      p_owner:"coach-a",p_member:"member-a",p_scope:"core_observations",
    });
    view.rerender(tree("coach-b"));
    expect(screen.queryByText(/above: 1.2 cm/i)).toBeNull();
  } finally {
    f.reply.mockReset();
  }
});
