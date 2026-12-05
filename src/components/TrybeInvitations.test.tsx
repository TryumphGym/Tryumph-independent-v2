import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import {
  cleanup,
  fireEvent,
  render,
  screen,
  waitFor,
} from "@testing-library/react";
import type { ReactNode } from "react";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { TrybeInvitationInbox, TrybeInviteFriends } from "./TrybeInvitations";
import { CreateTrybe } from "./TrybeGroups";

const provider = vi.hoisted(() => ({ rpc: vi.fn() }));
vi.mock("@/integrations/supabase/client", () => ({
  supabase: { rpc: provider.rpc },
}));

function renderWithQuery(content: ReactNode) {
  const queryClient = new QueryClient();
  return render(
    <QueryClientProvider client={queryClient}>{content}</QueryClientProvider>,
  );
}
const queryResult = (data: unknown) => ({
  abortSignal: async () => ({ data, error: null }),
});

beforeEach(() => {
  provider.rpc.mockReset();
});
afterEach(cleanup);

it("accepts the selected in-app invitation and refreshes membership", async () => {
  let pending = true;
  provider.rpc.mockImplementation((name: string) => {
    if (name === "list_my_trybe_invitations")
      return queryResult(
        pending
          ? [
              {
                id: "invitation-id",
                trybe_id: "private",
                trybe_name: "Private club",
                issuer_name: "Coach",
              },
            ]
          : [],
      );
    pending = false;
    return Promise.resolve({ data: "accepted", error: null });
  });
  const refreshMembership = vi.fn();
  renderWithQuery(
    <TrybeInvitationInbox accountId="member" onJoined={refreshMembership} />,
  );
  fireEvent.click(
    await screen.findByRole("button", {
      name: "Accept invitation to Private club",
    }),
  );
  expect(await screen.findByText(/You joined the Trybe/)).toBeInTheDocument();
  expect(provider.rpc).toHaveBeenCalledWith("decide_trybe_invitation", {
    p_invitation: "invitation-id",
    p_accept: true,
  });
  expect(refreshMembership).toHaveBeenCalledOnce();
  await waitFor(() =>
    expect(screen.queryByText(/Coach invited/)).not.toBeInTheDocument(),
  );
});

it("uses the owner-selected friend and lets the owner revoke the resulting invitation", async () => {
  let pending = false;
  provider.rpc.mockImplementation((name: string) => {
    if (name === "list_outgoing_trybe_invitations")
      return queryResult(
        pending
          ? [{ id: "invitation-id", recipient_name: "Synthetic friend" }]
          : [],
      );
    pending = name === "issue_trybe_invitation";
    return Promise.resolve({
      data: pending ? "invitation-id" : "revoked",
      error: null,
    });
  });
  renderWithQuery(
    <TrybeInviteFriends
      trybe="private"
      accountId="owner"
      friends={[
        {
          friend_id: "friend-id",
          friend_name: "Synthetic friend",
          partner: false,
        },
      ]}
    />,
  );
  expect(
    screen.getByRole("button", { name: "Send invitation" }),
  ).toBeDisabled();
  fireEvent.change(screen.getByLabelText("Choose a friend"), {
    target: { value: "friend-id" },
  });
  fireEvent.click(screen.getByRole("button", { name: "Send invitation" }));
  await waitFor(() =>
    expect(provider.rpc).toHaveBeenCalledWith("issue_trybe_invitation", {
      p_trybe: "private",
      p_recipient: "friend-id",
    }),
  );
  fireEvent.click(
    await screen.findByRole("button", {
      name: "Revoke invitation for Synthetic friend",
    }),
  );
  expect(await screen.findByText("Invitation revoked.")).toBeInTheDocument();
  expect(provider.rpc).toHaveBeenCalledWith("revoke_trybe_invitation", {
    p_invitation: "invitation-id",
  });
});

it("creates an invitation-only Trybe via the normal form and retries with the same request ID", async () => {
  provider.rpc
    .mockResolvedValueOnce({ error: new Error("Temporary fixture error") })
    .mockResolvedValueOnce({ data: "new-group", error: null });
  const created = vi.fn();
  renderWithQuery(<CreateTrybe onCreated={created} />);
  fireEvent.click(screen.getByText("Create a Trybe", { selector: "summary" }));
  fireEvent.change(screen.getByLabelText("Trybe name"), {
    target: { value: "Private QA group" },
  });
  fireEvent.change(screen.getByLabelText("Who can join"), {
    target: { value: "invitation" },
  });
  fireEvent.click(screen.getByRole("button", { name: "Create Trybe" }));
  expect(await screen.findByRole("alert")).toHaveTextContent(
    "Temporary fixture error",
  );
  fireEvent.click(screen.getByRole("button", { name: "Create Trybe" }));
  await waitFor(() =>
    expect(created).toHaveBeenCalledExactlyOnceWith("new-group"),
  );
  expect(provider.rpc).toHaveBeenCalledTimes(2);
  expect(provider.rpc.mock.calls[0]).toEqual([
    "create_member_trybe",
    {
      p_name: "Private QA group",
      p_description: "",
      p_admission_mode: "invitation",
      p_request: expect.any(String),
    },
  ]);
  expect(provider.rpc.mock.calls[1]).toEqual(provider.rpc.mock.calls[0]);
});
