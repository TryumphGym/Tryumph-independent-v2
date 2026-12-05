import { useState } from "react";
import { useMutation, useQuery } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import type { Friend } from "@/lib/community";

export function TrybeInvitationInbox({
  accountId,
  onJoined,
}: {
  accountId: string;
  onJoined: () => void;
}) {
  const inbox = useQuery({
    queryKey: ["trybe-invitations", accountId],
    gcTime: 0,
    retry: false,
    queryFn: async ({ signal }) => {
      const result = await supabase
        .rpc("list_my_trybe_invitations")
        .abortSignal(signal);
      if (result.error) throw result.error;
      return result.data;
    },
  });
  const decision = useMutation({
    mutationFn: async ({ id, accept }: { id: string; accept: boolean }) => {
      const result = await supabase.rpc("decide_trybe_invitation", {
        p_invitation: id,
        p_accept: accept,
      });
      if (result.error) throw result.error;
      return result.data;
    },
    onSuccess: (status) => {
      void inbox.refetch();
      if (status === "accepted") onJoined();
    },
    onError: () => {
      void inbox.refetch();
    },
  });
  const invitations = !inbox.isError ? (inbox.data ?? []) : [];

  return (
    <section className="card mb-4 space-y-2 p-4" aria-label="Trybe invitations">
      <h2 className="font-semibold">Trybe invitations</h2>
      {inbox.isPending ? <p role="status">Loading invitations…</p> : null}
      {inbox.isError ? (
        <p role="alert">
          Invitations could not load.{" "}
          <button
            type="button"
            className="underline"
            onClick={() => void inbox.refetch()}
          >
            Retry
          </button>
        </p>
      ) : null}
      {decision.isError && (
        <p role="alert">
          This invitation could not be updated. It may no longer be available.
        </p>
      )}
      {decision.data === "accepted" && (
        <p role="status">
          You joined the Trybe. Its posts now appear in your joined feed.
        </p>
      )}
      {decision.data === "declined" && (
        <p role="status">Invitation declined.</p>
      )}
      {!inbox.isPending && !inbox.isError && invitations.length === 0 && (
        <p>No pending invitations.</p>
      )}
      {invitations.map((invitation) => (
        <div className="flex flex-wrap items-center gap-2" key={invitation.id}>
          <span>
            {invitation.issuer_name} invited you to {invitation.trybe_name}.
          </span>
          <button
            type="button"
            className="btn btn-primary"
            disabled={decision.isPending}
            aria-label={`Accept invitation to ${invitation.trybe_name}`}
            onClick={() => decision.mutate({ id: invitation.id, accept: true })}
          >
            Accept
          </button>
          <button
            type="button"
            className="btn btn-outline"
            disabled={decision.isPending}
            aria-label={`Decline invitation to ${invitation.trybe_name}`}
            onClick={() =>
              decision.mutate({ id: invitation.id, accept: false })
            }
          >
            Decline
          </button>
        </div>
      ))}
    </section>
  );
}

export function TrybeInviteFriends({
  accountId,
  trybe,
  friends,
}: {
  accountId: string;
  trybe: string;
  friends: Friend[];
}) {
  const [recipient, setRecipient] = useState("");
  const outgoing = useQuery({
    queryKey: ["trybe-outgoing-invitations", accountId, trybe],
    gcTime: 0,
    retry: false,
    queryFn: async ({ signal }) => {
      const result = await supabase
        .rpc("list_outgoing_trybe_invitations", {
          p_trybe: trybe,
        })
        .abortSignal(signal);
      if (result.error) throw result.error;
      return result.data;
    },
  });
  const update = useMutation({
    mutationFn: async (action: { issueTo: string } | { revoke: string }) => {
      const result =
        "issueTo" in action
          ? await supabase.rpc("issue_trybe_invitation", {
              p_trybe: trybe,
              p_recipient: action.issueTo,
            })
          : await supabase.rpc("revoke_trybe_invitation", {
              p_invitation: action.revoke,
            });
      if (result.error) throw result.error;
      return "issueTo" in action
        ? "Invitation sent in Tryumph."
        : "Invitation revoked.";
    },
    onSuccess: () => {
      void outgoing.refetch();
    },
  });
  return (
    <section aria-label="Invite friends to Trybe" className="space-y-2">
      <h2 className="font-semibold">Invite friends</h2>
      <form
        className="flex flex-wrap items-end gap-2"
        onSubmit={(event) => {
          event.preventDefault();
          if (
            !update.isPending &&
            friends.some((friend) => friend.friend_id === recipient)
          )
            update.mutate({ issueTo: recipient });
        }}
      >
        <label>
          Choose a friend
          <select
            className="field"
            value={recipient}
            onChange={(event) => setRecipient(event.currentTarget.value)}
          >
            <option value="">Select a friend</option>
            {friends.map((friend) => (
              <option key={friend.friend_id} value={friend.friend_id}>
                {friend.friend_name}
              </option>
            ))}
          </select>
        </label>
        <button
          type="submit"
          className="btn btn-primary"
          disabled={!recipient || update.isPending}
        >
          Send invitation
        </button>
      </form>
      {update.isError && (
        <p role="alert">This invitation could not be updated.</p>
      )}
      {update.data && <p role="status">{update.data}</p>}
      {outgoing.isError && (
        <p role="alert">
          Pending invitations could not load.{" "}
          <button
            type="button"
            className="underline"
            onClick={() => void outgoing.refetch()}
          >
            Retry
          </button>
        </p>
      )}
      {(!outgoing.isError ? (outgoing.data ?? []) : []).map((invitation) => (
        <div className="flex flex-wrap items-center gap-2" key={invitation.id}>
          <span>{invitation.recipient_name} · Pending</span>
          <button
            type="button"
            className="btn btn-outline"
            disabled={update.isPending}
            aria-label={`Revoke invitation for ${invitation.recipient_name}`}
            onClick={() => update.mutate({ revoke: invitation.id })}
          >
            Revoke
          </button>
        </div>
      ))}
    </section>
  );
}
