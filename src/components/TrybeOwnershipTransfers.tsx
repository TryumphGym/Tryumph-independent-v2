import { useState } from "react";
import { useMutation, useQuery } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";

export function TrybeOwnershipOfferControls({
  trybe,
  viewer,
  candidates,
}: {
  trybe: string;
  viewer: string;
  candidates: { user_id: string; display_name: string }[];
}) {
  const [recipient, setRecipient] = useState("");
  const outgoing = useQuery({
    queryKey: ["trybe-ownership-outgoing", viewer, trybe],
    gcTime: 0,
    retry: false,
    queryFn: async ({ signal }) => {
      const result = await supabase
        .rpc("my_outgoing_trybe_ownership_offer", { p_trybe: trybe })
        .abortSignal(signal);
      if (result.error) throw result.error;
      return result.data[0] ?? null;
    },
  });
  const action = useMutation({
    mutationFn: async (
      request: { recipient: string } | { withdraw: string },
    ) => {
      const result =
        "recipient" in request
          ? await supabase.rpc("offer_trybe_ownership", {
              p_trybe: trybe,
              p_recipient: request.recipient,
            })
          : await supabase.rpc("withdraw_trybe_ownership_offer", {
              p_offer: request.withdraw,
            });
      if (result.error) throw result.error;
      return "recipient" in request
        ? "Ownership offer sent."
        : "Ownership offer withdrawn.";
    },
    onSuccess: async () => {
      setRecipient("");
      await outgoing.refetch();
    },
  });
  const recipientIsListed = candidates.some(
    (member) => member.user_id === recipient,
  );
  return (
    <section
      className="space-y-2 border-t pt-3"
      aria-label="Transfer Trybe ownership"
    >
      <h3 className="font-semibold">Transfer ownership</h3>
      <p className="text-sm text-muted-foreground">
        You keep ownership until the member accepts. They must meet the Trybe
        ownership limit.
      </p>
      {outgoing.isPending && <p role="status">Checking ownership offers…</p>}
      {outgoing.isError && (
        <p role="alert">
          Could not load the ownership offer.{" "}
          <button
            type="button"
            className="underline"
            onClick={() => void outgoing.refetch()}
          >
            Retry
          </button>
        </p>
      )}
      {action.isError && (
        <p role="alert">
          Could not update this ownership offer. Please try again.
        </p>
      )}
      {action.isSuccess && <p role="status">{action.data}</p>}
      {outgoing.isSuccess &&
        (outgoing.data ? (
          <div className="flex flex-wrap items-center gap-2">
            <p>Awaiting acceptance from {outgoing.data.recipient_name}.</p>
            <button
              type="button"
              className="btn btn-outline"
              disabled={action.isPending}
              onClick={() => action.mutate({ withdraw: outgoing.data!.id })}
            >
              Withdraw offer
            </button>
          </div>
        ) : (
          <form
            className="flex flex-wrap items-end gap-2"
            onSubmit={(event) => {
              event.preventDefault();
              if (recipientIsListed && !action.isPending)
                action.mutate({ recipient });
            }}
          >
            <label>
              Choose a current member
              <select
                className="field"
                value={recipient}
                onChange={(event) => setRecipient(event.currentTarget.value)}
              >
                <option value="">Select a member</option>
                {candidates.map((member) => (
                  <option key={member.user_id} value={member.user_id}>
                    {member.display_name}
                  </option>
                ))}
              </select>
            </label>
            <button
              type="submit"
              className="btn btn-outline"
              disabled={!recipientIsListed || action.isPending}
            >
              Offer ownership
            </button>
          </form>
        ))}
    </section>
  );
}

export function TrybeOwnershipInbox({
  viewer,
  onAccepted,
}: {
  viewer: string;
  onAccepted: (id: string) => void;
}) {
  const [confirm, setConfirm] = useState<string | null>(null);
  const inbox = useQuery({
    queryKey: ["trybe-ownership-inbox", viewer],
    gcTime: 0,
    retry: false,
    queryFn: async ({ signal }) => {
      const result = await supabase
        .rpc("list_my_trybe_ownership_offers")
        .abortSignal(signal);
      if (result.error) throw result.error;
      return result.data;
    },
  });
  const action = useMutation({
    mutationFn: async (request: {
      id: string;
      trybe: string;
      accept: boolean;
    }) => {
      const result = await supabase.rpc("decide_trybe_ownership_offer", {
        p_offer: request.id,
        p_accept: request.accept,
      });
      if (result.error) {
        if (result.error.message === "Members may own up to two Trybes")
          throw new Error(
            "You already own two Trybes. This offer is still pending.",
          );
        throw new Error("This ownership offer could not be updated.");
      }
      return result.data;
    },
    onSuccess: async (result, request) => {
      setConfirm(null);
      await inbox.refetch();
      if (result === "accepted") onAccepted(request.trybe);
    },
  });
  const offers = inbox.isSuccess ? inbox.data : [];
  if (!offers.length && !inbox.isError && !action.isError && !action.isSuccess)
    return null;
  return (
    <section
      className="card mb-4 space-y-2 p-4"
      aria-label="Trybe ownership offers"
    >
      <h2 className="font-semibold">Trybe ownership offers</h2>
      {inbox.isError && (
        <p role="alert">
          Ownership offers could not load.{" "}
          <button
            type="button"
            className="underline"
            onClick={() => void inbox.refetch()}
          >
            Retry
          </button>
        </p>
      )}
      {action.isError && <p role="alert">{action.error.message}</p>}
      {action.isSuccess && (
        <p role="status">
          {action.data === "accepted"
            ? "You now own this Trybe."
            : "Ownership offer declined."}
        </p>
      )}
      {offers.map((offer) => (
        <div className="space-y-2 rounded border p-3" key={offer.id}>
          <p>
            {offer.owner_name} offered you ownership of {offer.trybe_name}.
          </p>
          {confirm === offer.id ? (
            <fieldset>
              <legend>Accept ownership of {offer.trybe_name}?</legend>
              <p>
                You will take over owner permissions. The current owner will
                lose those permissions.
              </p>
              <button
                type="button"
                className="btn btn-primary"
                disabled={action.isPending}
                onClick={() =>
                  action.mutate({
                    id: offer.id,
                    trybe: offer.trybe_id,
                    accept: true,
                  })
                }
              >
                Confirm ownership
              </button>{" "}
              <button
                type="button"
                className="btn btn-ghost"
                disabled={action.isPending}
                onClick={() => setConfirm(null)}
              >
                Cancel
              </button>
            </fieldset>
          ) : (
            <div className="flex flex-wrap gap-2">
              <button
                type="button"
                className="btn btn-primary"
                disabled={action.isPending}
                aria-label={`Accept ownership of ${offer.trybe_name}`}
                onClick={() => {
                  action.reset();
                  setConfirm(offer.id);
                }}
              >
                Accept ownership
              </button>
              <button
                type="button"
                className="btn btn-outline"
                disabled={action.isPending}
                aria-label={`Decline ownership of ${offer.trybe_name}`}
                onClick={() =>
                  action.mutate({
                    id: offer.id,
                    trybe: offer.trybe_id,
                    accept: false,
                  })
                }
              >
                Decline
              </button>
            </div>
          )}
        </div>
      ))}
    </section>
  );
}
