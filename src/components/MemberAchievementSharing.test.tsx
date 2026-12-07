import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";

const { rpc } = vi.hoisted(() => ({ rpc: vi.fn() }));
vi.mock("@/integrations/supabase/client", () => ({ supabase: { rpc } }));

import { MemberAchievementSharing } from "./MemberAchievementSharing";

afterEach(() => {
  cleanup();
  rpc.mockReset();
});
it("shares only the explicitly selected audience, withdraws it and clears account-local state", async () => {
  let outgoing: unknown[] = [];
  rpc.mockImplementation((name: string, args: { p_owner: string }) => {
    if (name === "my_earned_tryumph_share_options") {
      return {
        abortSignal: async () => ({
          error: null,
          data: {
            friends:
              args.p_owner === "owner"
                ? [{ id: "friend", name: "Synthetic friend", partner: true }]
                : [],
            trybes: [],
            outgoing: args.p_owner === "owner" ? outgoing : [],
            incoming: [],
          },
        }),
      };
    }
    if (name === "share_my_earned_tryumph") {
      outgoing = [
        {
          id: "share",
          achievement: "first_goal",
          audience: "partner",
          targetName: "Synthetic friend",
        },
      ];
    } else if (name === "withdraw_my_earned_tryumph_share") {
      outgoing = [];
    }
    return Promise.resolve({ error: null });
  });
  const client = new QueryClient();
  function view(owner: string) {
    return (
      <QueryClientProvider client={client}>
        <MemberAchievementSharing
          key={owner}
          owner={owner}
          achievements={
            owner === "owner"
              ? [{ id: "first_goal", title: "Private award" }]
              : []
          }
        />
      </QueryClientProvider>
    );
  }
  function openSharing() {
    const disclosure = screen
      .getByText("Share or manage a celebration")
      .closest("details");
    if (!disclosure) throw new Error("Sharing disclosure missing");
    disclosure.open = true;
    fireEvent(disclosure, new Event("toggle"));
  }

  const mounted = render(view("owner"));
  expect(rpc).not.toHaveBeenCalled();
  openSharing();
  const send = await screen.findByRole("button", {
    name: "Share generic celebration",
  });
  expect(send).toBeDisabled();
  fireEvent.change(screen.getByLabelText("Earned Tryumph"), {
    target: { value: "first_goal" },
  });
  fireEvent.change(screen.getByLabelText("Who can see this"), {
    target: { value: "partner" },
  });
  fireEvent.change(screen.getByLabelText("Share with"), {
    target: { value: "friend" },
  });
  fireEvent.click(send);
  fireEvent.click(await screen.findByRole("button", { name: "Withdraw" }));
  await screen.findByText("Celebration withdrawn.");
  expect(rpc).toHaveBeenCalledWith("share_my_earned_tryumph", {
    p_owner: "owner",
    p_achievement: "first_goal",
    p_audience: "partner",
    p_target: "friend",
  });
  expect(rpc).toHaveBeenCalledWith("withdraw_my_earned_tryumph_share", {
    p_owner: "owner",
    p_share: "share",
  });

  mounted.rerender(view("another"));
  openSharing();
  await screen.findByText("No active celebrations shared with you.");
  expect(screen.queryByText("Synthetic friend")).toBeNull();
  expect(screen.queryByText("Private award")).toBeNull();
});
