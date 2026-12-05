import { useEffect, useState } from "react";
import { supabase } from "@/integrations/supabase/client";
import type { Friend } from "@/lib/community";
import { TrybeInviteFriends } from "./TrybeInvitations";

type Admission = { mode: string; status: string | null; can_review: boolean };
type Request = { applicant_id: string; applicant_name: string };
type Props = {
  trybe: string;
  signedIn: boolean;
  joined: boolean;
  membershipsReady: boolean;
  invitationOwner?: { accountId: string; friends: Friend[] };
  onOpenJoin: () => void;
  onLeave: () => void;
  onMembershipChanged: () => void;
};

export function TrybeAdmission({
  trybe,
  signedIn,
  joined,
  membershipsReady,
  invitationOwner,
  onOpenJoin,
  onLeave,
  onMembershipChanged,
}: Props) {
  const [state, setState] = useState<Admission | null>(null);
  const [requests, setRequests] = useState<Request[]>([]);
  const [version, setVersion] = useState(0);
  const [loading, setLoading] = useState(signedIn);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const refresh = () => setVersion((n) => n + 1);

  useEffect(() => {
    if (!signedIn) return;
    let active = true;
    setLoading(true);
    setError("");
    void (async () => {
      try {
        const result = await supabase.rpc("trybe_join_state", {
          p_trybe: trybe,
        });
        if (!active) return;
        if (result.error) throw result.error;
        const next = result.data[0] ?? null;
        setState(next);
        if (next?.can_review) {
          const list = await supabase.rpc("list_trybe_join_requests", {
            p_trybe: trybe,
          });
          if (!active) return;
          if (list.error) throw list.error;
          setRequests(list.data);
        }
      } catch {
        if (active) {
          setError("Trybe membership could not load.");
          setState(null);
          setRequests([]);
        }
      } finally {
        if (active) setLoading(false);
      }
    })();
    return () => {
      active = false;
    };
  }, [signedIn, trybe, version]);

  const requestAdmission = async () => {
    setBusy(true);
    setError("");
    try {
      const { error } = await supabase.rpc("request_trybe_join", {
        p_trybe: trybe,
      });
      if (error) throw error;
      refresh();
      onMembershipChanged();
    } catch {
      setError("Could not request membership. Please try again.");
    } finally {
      setBusy(false);
    }
  };

  const review = async (applicant: string, approve: boolean) => {
    setBusy(true);
    setError("");
    try {
      const { error } = await supabase.rpc("review_trybe_join_request", {
        p_trybe: trybe,
        p_applicant: applicant,
        p_approve: approve,
      });
      if (error) throw error;
      refresh();
    } catch {
      setError("Could not decide this request. Refresh before trying again.");
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="space-y-2">
      {error && (
        <p role="alert">
          {error}{" "}
          <button type="button" className="underline" onClick={refresh}>
            Refresh
          </button>
        </p>
      )}
      {loading ? (
        <p role="status">Checking Trybe membership…</p>
      ) : state?.status === "removed" ? (
        <>
          <p role="status">Your membership in this Trybe was removed.</p>
          <button type="button" className="btn btn-outline" onClick={refresh}>
            Check membership status
          </button>
        </>
      ) : joined && invitationOwner ? (
        <p>You own this Trybe.</p>
      ) : joined ? (
        <button type="button" className="btn btn-ghost" onClick={onLeave}>
          Leave Trybe
        </button>
      ) : !signedIn || state?.mode === "public" ? (
        <button
          type="button"
          className="btn btn-primary"
          onClick={onOpenJoin}
          disabled={signedIn && !membershipsReady}
        >
          Join Trybe
        </button>
      ) : state?.mode === "approval" ? (
        <>
          {state.status === null ? (
            <button
              type="button"
              className="btn btn-primary"
              disabled={busy}
              onClick={() => void requestAdmission()}
            >
              Request to join
            </button>
          ) : state.status === "pending" ? (
            <p role="status">Membership request pending</p>
          ) : state.status === "denied" ? (
            <p role="status">Membership request declined</p>
          ) : state.status === "joined" ? (
            <p role="status">Membership approved</p>
          ) : (
            <p>
              Your previous membership was approved. Contact the Trybe owner to
              rejoin.
            </p>
          )}
          {(state.status === "pending" || state.status === "joined") && (
            <button
              type="button"
              className="btn btn-outline"
              onClick={() => {
                refresh();
                onMembershipChanged();
              }}
            >
              Check membership status
            </button>
          )}
        </>
      ) : state?.mode === "invitation" ? (
        <p>Invitation-only Trybe</p>
      ) : (
        !error && <p>This Trybe is unavailable.</p>
      )}
      {state?.mode === "invitation" && invitationOwner && (
        <TrybeInviteFriends
          accountId={invitationOwner.accountId}
          trybe={trybe}
          friends={invitationOwner.friends}
        />
      )}
      {state?.can_review && (
        <section aria-label="Membership requests" className="space-y-2">
          <h2 className="font-semibold">Membership requests</h2>
          {requests.length === 0 && <p>No pending requests.</p>}
          {requests.map((request) => (
            <div
              key={request.applicant_id}
              className="flex flex-wrap items-center gap-2"
            >
              <span>{request.applicant_name}</span>
              <button
                type="button"
                className="btn btn-outline"
                disabled={busy || loading}
                aria-label={`Approve request from ${request.applicant_name}`}
                onClick={() => void review(request.applicant_id, true)}
              >
                Approve
              </button>
              <button
                type="button"
                className="btn btn-ghost"
                disabled={busy || loading}
                aria-label={`Decline request from ${request.applicant_name}`}
                onClick={() => void review(request.applicant_id, false)}
              >
                Decline
              </button>
            </div>
          ))}
        </section>
      )}
    </div>
  );
}
