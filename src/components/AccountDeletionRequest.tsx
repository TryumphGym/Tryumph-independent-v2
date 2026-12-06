import { useState } from "react";
import { useMutation, useQuery } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";

export function AccountDeletionRequest({ accountId }: { accountId: string }) {
  const [confirmation, setConfirmation] = useState("");
  const receipt = useQuery({
    queryKey: ["account-deletion-request", accountId],
    queryFn: async ({ signal }) => {
      const result = await supabase
        .rpc("my_account_deletion_case")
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
    onSuccess: async () => {
      setConfirmation("");
      await receipt.refetch();
    },
  });

  return (
    <details className="card mb-6 p-5">
      <summary className="cursor-pointer font-semibold">
        Account deletion
      </summary>
      <p className="my-3 text-sm text-muted-foreground">
        Request a review to delete your account. Some transaction, safety, or
        compliance records may need to be retained.
      </p>
      {request.isSuccess || receipt.data ? (
        <div className="space-y-2 text-sm">
          <p role="status">
            {receipt.data?.review_state === "reviewing"
              ? "Your deletion request is being reviewed."
              : receipt.data?.review_state === "on_hold"
                ? "Your deletion request is on hold while Tryumph reviews the next steps."
                : "Your deletion request was received and is awaiting review."}
          </p>
          {receipt.data && (
            <p className="break-all text-muted-foreground">
              Case {receipt.data.case_id}
            </p>
          )}
        </div>
      ) : receipt.isPending ? (
        <p role="status">Checking for an existing request…</p>
      ) : receipt.isError ? (
        <p role="alert">
          Could not check your request status.{" "}
          <button
            type="button"
            className="underline"
            onClick={() => void receipt.refetch()}
          >
            Retry
          </button>
        </p>
      ) : (
        <form
          className="space-y-3"
          onSubmit={(event) => {
            event.preventDefault();
            if (confirmation === "DELETE" && !request.isPending)
              request.mutate();
          }}
        >
          <label className="block text-sm">
            Type DELETE to confirm your request
            <input
              className="field mt-1"
              value={confirmation}
              onChange={(event) => setConfirmation(event.currentTarget.value)}
              autoComplete="off"
            />
          </label>
          <button
            type="submit"
            className="btn btn-outline"
            disabled={confirmation !== "DELETE" || request.isPending}
          >
            {request.isPending ? "Submitting…" : "Request account deletion"}
          </button>
          {request.isError && (
            <p role="alert">Could not submit your request. Please try again.</p>
          )}
        </form>
      )}
    </details>
  );
}
