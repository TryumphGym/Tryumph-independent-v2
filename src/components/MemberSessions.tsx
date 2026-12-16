import { useEffect, useRef, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { useUserId } from "@/lib/community";
import { supabase } from "@/integrations/supabase/client";
import { SessionJoinButton } from "./SessionJoin";
import { cancelPrivateSession } from "@/lib/session-management.functions";
import { TRAINING_TIMES } from "@/lib/data";
export function MemberSessions({ trainer = false }: { trainer?: boolean }) {
  const owner = useUserId();
  return owner
    ? <PrivateSessions key={`${owner}:${trainer}`} owner={owner} trainer={trainer} />
    : <p role="status">Sign in to see your private sessions.</p>;
}

function PrivateSessions({ owner, trainer }: { owner: string; trainer: boolean }) {
  const [busy, setBusy] = useState(false);
  const [feedback, setFeedback] = useState<{ message: string; failed?: true }>();
  const [dates, setDates] = useState<Record<string, string>>({});
  const [times, setTimes] = useState<Record<string, string>>({});
  const actionLock = useRef(false);
  const active = useRef(true);
  useEffect(() => {
    active.current = true;
    return () => { active.current = false; };
  }, []);
  const sessions = useQuery({
    queryKey: ["private-sessions", owner, trainer],
    gcTime: 0,
    retry: false,
    queryFn: async ({ signal }) => {
      const bookings = await supabase.from("private_session_access")
        .select("*").eq(trainer ? "trainer_id" : "member_id", owner)
        .order("starts_at", { ascending: false }).abortSignal(signal);
      signal.throwIfAborted();
      if (bookings.error || !bookings.data) throw new Error("Sessions unavailable");
      if (!bookings.data.length) return { rows: [], requests: [] };

      // RLS scopes requests to the participants. Render only requests for a loaded booking.
      const requests = await supabase.from("private_reschedule_requests")
        .select("*").eq("status", "requested").order("created_at").abortSignal(signal);
      if (requests.error || !requests.data) throw new Error("Reschedule requests unavailable");
      return { rows: bookings.data, requests: requests.data };
    },
  });
  const data = sessions.isSuccess ? sessions.data : undefined;
  const locked = busy || sessions.isFetching;
  const actionsDisabled = locked || feedback?.failed === true;
  async function refreshSessions() {
    const result = await sessions.refetch();
    if (active.current && result.isSuccess && feedback?.failed) setFeedback(undefined);
  }
  async function action(
    operation: () => PromiseLike<{ error: { message: string } | null }>,
  ) {
    if (!data || sessions.isFetching || feedback?.failed || actionLock.current) return;
    actionLock.current = true;
    setBusy(true);
    setFeedback(undefined);
    try {
      const auth = await supabase.auth.getUser();
      if (auth.error || auth.data.user?.id !== owner || !active.current)
        throw new Error("Account changed");
      const result = await operation();
      if (result.error) throw result.error;
      if (!active.current) return;
      const updated = await sessions.refetch();
      if (updated.isError) throw updated.error;
      if (active.current) setFeedback({ message: "Session update saved." });
    } catch {
      if (active.current) setFeedback({
        message: "Could not confirm the session update. Refresh the current session before retrying.",
        failed: true,
      });
    } finally {
      actionLock.current = false;
      if (active.current) setBusy(false);
    }
  }
  return (
    <section className="card space-y-3 p-5">
      <h2 className="text-xl font-bold">
        {trainer ? "Booked private sessions" : "Your private sessions"}
      </h2>
      <p className="text-xs text-muted-foreground">
        Times are Central. A 25% deposit reserves a new session. The balance is
        collected after verified two-party waiting-room entry. Existing fully
        paid sessions are never charged again. Unfulfilled
        cancellations/no-shows receive full refunds under launch policy.
      </p>
      {sessions.isPending && <p role="status">Loading private sessions…</p>}
      {sessions.isError && (
        <div role="alert" className="space-y-2">
          <p>Could not load private sessions and reschedule requests.</p>
          <button type="button" className="btn btn-outline" disabled={locked}
            onClick={() => void refreshSessions()}>Retry private sessions</button>
        </div>
      )}
      {feedback && <p role={feedback.failed ? "alert" : "status"}>{feedback.message}</p>}
      {feedback?.failed && !sessions.isError && <button type="button" className="btn btn-outline"
        disabled={locked} onClick={() => void refreshSessions()}>Refresh private sessions</button>}
      {data?.rows.length === 0 && <p className="text-sm text-muted-foreground">No confirmed sessions yet.</p>}
      {data?.rows.map((row) => (
        <article
          className="space-y-3 rounded border p-3 text-sm"
          key={row.checkout_id}
        >
          <p>
            {row.day} at {row.time} · {row.status}
          </p>
          {row.payment_version === 2 && (
            <p>
              Total ${((row.total_cents ?? 0) / 100).toFixed(2)} · Deposit $
              {((row.deposit_cents ?? 0) / 100).toFixed(2)} · Balance $
              {((row.balance_cents ?? 0) / 100).toFixed(2)}
              {row.transfer_used ? " · Deposit transfer used" : ""}
            </p>
          )}
          {["paid", "deposit_paid", "balance_pending"].includes(row.status) && (
            <SessionJoinButton
              trainerId={row.trainer_id}
              date={row.day}
              time={row.time}
              title="Private training"
              hostName="Your trainer"
              isTrainer={trainer}
              accessEndsAt={
                row.payment_version === 2
                  ? new Date(
                      row.both_present_at
                        ? Date.parse(row.both_present_at) + 3600000
                        : Date.parse(row.starts_at) + 15 * 60000,
                    ).toISOString()
                  : undefined
              }
            />
          )}
          {!trainer && row.payment_version === 2 &&
            row.status === "paid" &&
            !row.delivered_at &&
            row.both_present_at &&
            Date.parse(row.both_present_at) + 3600000 < Date.now() && (
              <button
                className="btn btn-primary"
                disabled={actionsDisabled}
                onClick={() =>
                  void action(() =>
                    supabase.rpc("confirm_private_delivery", {
                      p_booking: row.checkout_id,
                    }),
                  )
                }
              >
                Confirm session received and release earnings
              </button>
            )}
          {!row.delivered_at &&
            [
              "paid",
              "deposit_paid",
              "balance_pending",
              "credential_hold",
            ].includes(row.status) && (
              <button
                className="btn btn-outline"
                disabled={actionsDisabled}
                onClick={() =>
                  void action(async () => {
                    await cancelPrivateSession({
                      data: { owner, checkoutId: row.checkout_id },
                    });
                    return { error: null };
                  })
                }
              >
                Cancel and request full refund
              </button>
            )}
          {!trainer &&
            row.payment_version === 2 &&
            !row.transfer_used &&
            ["deposit_paid", "credential_hold"].includes(row.status) && (
              <div className="flex flex-wrap items-end gap-2">
                <label>
                  Propose new day
                  <input
                    className="field"
                    type="date"
                    value={dates[row.checkout_id] ?? ""}
                    onChange={(e) =>
                      setDates((d) => ({
                        ...d,
                        [row.checkout_id]: e.target.value,
                      }))
                    }
                  />
                </label>
                <label>
                  Central time
                  <select
                    className="field"
                    value={times[row.checkout_id] ?? ""}
                    onChange={(e) =>
                      setTimes((t) => ({
                        ...t,
                        [row.checkout_id]: e.target.value,
                      }))
                    }
                  >
                    <option value="">Choose time</option>
                    {TRAINING_TIMES.map((t) => (
                      <option key={t}>{t}</option>
                    ))}
                  </select>
                </label>
                <button
                  className="btn btn-outline"
                  disabled={
                    actionsDisabled || !dates[row.checkout_id] || !times[row.checkout_id]
                  }
                  onClick={() =>
                    void action(() =>
                      supabase.rpc("request_private_reschedule", {
                        p_booking: row.checkout_id,
                        p_day: dates[row.checkout_id]!,
                        p_time: times[row.checkout_id]!,
                      }),
                    )
                  }
                >
                  Request one-time deposit transfer
                </button>
              </div>
            )}
          {data.requests
            .filter((r) => r.booking_id === row.checkout_id)
            .map((r) => (
              <div key={r.id} className="rounded border p-2">
                <p>
                  Requested: {r.day} at {r.time}. Same trainer, same agreed
                  price and deposit.
                </p>
                {trainer ? (
                  <div className="flex flex-wrap gap-2">
                    {[true, false].map((approve) => (
                      <button
                        key={String(approve)}
                        className="btn btn-outline"
                        disabled={actionsDisabled}
                        onClick={() =>
                          void action(() =>
                            supabase.rpc("approve_private_reschedule", {
                              p_request: r.id,
                              p_approve: approve,
                            }),
                          )
                        }
                      >
                        {approve ? "Approve transfer" : "Decline"}
                      </button>
                    ))}
                  </div>
                ) : (
                  <p>
                    Waiting for your trainer’s decision. Your right to a refund
                    remains available.
                  </p>
                )}
              </div>
            ))}
        </article>
      ))}
    </section>
  );
}
