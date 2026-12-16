import { useRef, useState } from "react";
import { useMutation, useQuery } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";

export function AccountDeletionRequest({ accountId }: { accountId: string }) {
  return <DeletionRequest key={accountId} accountId={accountId}/>;
}
function DeletionRequest({accountId}:{accountId:string}) {
  const [confirmation, setConfirmation] = useState("");
  const lock=useRef(false);
  const receipt = useQuery({
    queryKey: ["account-deletion-request", accountId],
    gcTime: 0,
    retry: false,
    queryFn: async ({ signal }) => {
      const result = await supabase
        .rpc("account_deletion_receipt",{p_account:accountId})
        .abortSignal(signal);
      if (result.error) throw result.error;
      return result.data[0] ?? null;
    },
  });
  const request = useMutation({
    mutationFn: async () => {
      const result = await supabase.rpc("request_account_deletion", {
        p_account: accountId,
        p_confirmation: confirmation,
      });
      if (result.error) throw result.error;
      return result.data;
    },
    onSettled: () => { lock.current=false; },
    onError: async () => {
      // The request is idempotent, and a lost response can still leave a receipt.
      await receipt.refetch();
    },
    onSuccess: async () => {
      setConfirmation("");
      await receipt.refetch();
    },
  });

  const received = request.isSuccess || !!receipt.data;
  return (
    <details className="card mb-6 p-5">
      <summary className="cursor-pointer font-semibold">
        Account deletion
      </summary>
      <p className="my-3 text-sm text-muted-foreground">
        Request a review to delete your account. Some transaction, safety, or
        compliance records may need to be retained.
      </p>
      {received ? (
        <div className="space-y-2 text-sm">
          <p role="status">
            {receipt.data?.review_state === "reviewing"
              ? "Your deletion request is being reviewed."
              : receipt.data?.review_state === "on_hold"
                ? "Your deletion request is on hold while Tryumph reviews the next steps."
                : receipt.data
                  ? "Your deletion request was received and is awaiting review."
                  : "Your deletion request was received."}
          </p>
          {receipt.data && (
            <p className="break-all text-muted-foreground">
              Case {receipt.data.case_id}
            </p>
          )}
        </div>
      ) : receipt.isPending ? (
        <p role="status">Checking for an existing request…</p>
      ) : receipt.isError ? null : (
        <form
          className="space-y-3"
          onSubmit={(event) => {
            event.preventDefault();
            if (confirmation === "DELETE" && receipt.isSuccess && !receipt.isFetching &&
              !receipt.data && !request.isPending && !lock.current) {
              lock.current=true;
              request.mutate();
            }
          }}
        >
          <label className="block text-sm">
            Type DELETE to confirm your request
            <input
              className="field mt-1"
              value={confirmation}
              onChange={(event) => setConfirmation(event.currentTarget.value)}
              disabled={request.isPending}
              autoComplete="off"
            />
          </label>
          <button
            type="submit"
            className="btn btn-outline"
            disabled={confirmation !== "DELETE" || request.isPending || receipt.isFetching}
          >
            {request.isPending ? "Submitting…" : "Request account deletion"}
          </button>
          {request.isError && (
            <p role="alert">Your request could not be confirmed. No receipt was found. You can retry.</p>
          )}
        </form>
      )}
      {receipt.isError && (
        <p role="alert">
          Could not check your request status.{" "}
          <button type="button" className="underline" disabled={receipt.isFetching || request.isPending}
            onClick={() => void receipt.refetch()}>Retry status check</button>
        </p>
      )}
    </details>
  );
}
