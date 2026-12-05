import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { TrybeMemberRoster } from "./TrybeMemberRoster";

const backend = vi.hoisted(() => ({ rpc: vi.fn() }));
vi.mock("@/integrations/supabase/client", () => ({
  supabase: { rpc: backend.rpc },
}));

beforeEach(() => {
  backend.rpc.mockReset();
});
afterEach(cleanup);

it("confirms a scoped removal and separately allows future rejoining", async () => {
  let removed = false;
  let rosterAvailable = true;
  let postModerator = false;
  backend.rpc.mockImplementation(
    (name: string, params: { p_remove: boolean; p_enabled: boolean }) => {
      if (name === "list_my_trybe_member_roster")
        return {
          abortSignal: async () => ({
            data: rosterAvailable
              ? [
                  {
                    user_id: "member-id",
                    display_name: "Synthetic member",
                    removed,
                    post_moderator: postModerator,
                  },
                ]
              : [],
            error: null,
          }),
        };
      if (name === "set_trybe_post_moderator") {
        postModerator = params.p_enabled;
        return Promise.resolve({ data: postModerator, error: null });
      }
      removed = params.p_remove;
      if (!removed) rosterAvailable = false;
      return Promise.resolve({ data: removed, error: null });
    },
  );
  render(
    <QueryClientProvider client={new QueryClient()}>
      <TrybeMemberRoster trybe="managed-group" viewer="owner" />
    </QueryClientProvider>,
  );
  fireEvent.click(
    screen.getByText("Manage Trybe members", { selector: "summary" }),
  );
  fireEvent.click(
    await screen.findByRole("button", {
      name: "Grant post moderation for Synthetic member",
    }),
  );
  fireEvent.click(
    await screen.findByRole("button", {
      name: "Revoke post moderation for Synthetic member",
    }),
  );
  await screen.findByText("Post moderation revoked.");
  const remove = await screen.findByRole("button", {
    name: "Remove Synthetic member from this Trybe",
  });
  fireEvent.click(remove);
  fireEvent.click(screen.getByRole("button", { name: "Cancel" }));
  expect(backend.rpc).not.toHaveBeenCalledWith(
    "set_trybe_member_removal",
    expect.anything(),
  );

  fireEvent.click(remove);
  fireEvent.click(screen.getByRole("button", { name: "Confirm removal" }));
  expect(await screen.findByText("Member removed.")).toBeInTheDocument();
  expect(backend.rpc).toHaveBeenCalledWith("set_trybe_member_removal", {
    p_trybe: "managed-group",
    p_member: "member-id",
    p_remove: true,
  });
  fireEvent.click(
    await screen.findByRole("button", {
      name: "Allow Synthetic member to rejoin",
    }),
  );
  expect(
    await screen.findByText(/Membership will require a new join/),
  ).toBeInTheDocument();
  expect(backend.rpc).toHaveBeenCalledWith("set_trybe_member_removal", {
    p_trybe: "managed-group",
    p_member: "member-id",
    p_remove: false,
  });
});
