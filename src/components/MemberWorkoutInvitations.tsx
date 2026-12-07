import { useQuery, useQueryClient } from "@tanstack/react-query";
import { Link } from "@tanstack/react-router";
import { useRef, useState } from "react";
import { toast } from "sonner";
import { supabase } from "@/integrations/supabase/client";
import { readLocalCalendarDate } from "@/lib/member-calendar";

type InvitationProps = {
  userId: string;
  partners: { partner_id: string; partner_name: string }[];
  onPlanned: (date: Date) => void;
};
export function MemberWorkoutInvitations(props: InvitationProps) {
  return <WorkoutInvitations key={props.userId} {...props}/>;
}
function WorkoutInvitations({userId,partners,onPlanned}: InvitationProps) {
  const client = useQueryClient();
  const [partner, setPartner] = useState("");
  const [search, setSearch] = useState("");
  const [workout, setWorkout] = useState("");
  const [accepting, setAccepting] = useState<string | null>(null);
  const [time, setTime] = useState("");
  const [busy, setBusy] = useState(false);
  const lock=useRef(false);
  const invitations = useQuery({
    queryKey: ["member-workout-invitations", userId],
    gcTime: 0,
    retry: false,
    refetchInterval: 5000,
    queryFn: async ({ signal }) => {
      const records = await supabase
        .rpc("member_workout_invitation_inbox",{p_owner:userId})
        .abortSignal(signal);
      if (records.error) throw records.error;
      return records.data;
    },
  });
  const term = search.trim();
  const workouts = useQuery({
    queryKey: ["member-workout-invite-picker", term],
    enabled: partners.length > 0,
    retry: false,
    queryFn: async ({ signal }) => {
      const catalog = supabase
        .from("public_workout_catalog")
        .select("id,title")
        .order("title")
        .limit(40)
        .abortSignal(signal);
      const escaped = term.replace(/[\\%_]/g, "\\$&");
      const result = await (term
        ? catalog.ilike("title", `%${escaped}%`)
        : catalog);
      if (result.error) throw result.error;
      return result.data.filter((entry) => entry.id && entry.title);
    },
  });

  async function change(
    action: () => PromiseLike<{ error: unknown }>,
    date?: Date,
  ) {
    if(lock.current)return;
    lock.current=true;
    setBusy(true);
    try {
      const result = await action();
      if (result.error) throw result.error;
      const inbox = { queryKey: ["member-workout-invitations", userId] };
      await client.cancelQueries(inbox);
      if (date) {
        const calendar = { queryKey: ["member-calendar", userId] };
        await client.cancelQueries(calendar);
        onPlanned(date);
        void client.invalidateQueries(calendar);
      }
      setAccepting(null);
      setTime("");
      await client.invalidateQueries(inbox);
    } catch {
      toast.error("Could not update this workout invitation.");
    } finally {
      lock.current=false;
      setBusy(false);
    }
  }

  return (
    <div className="space-y-4 pt-3">
      <p className="text-sm text-muted-foreground">
        Invite a mutual partner to try a public workout independently. The time
        they choose is private.
      </p>
      {!partners.length && (
        <p className="text-sm">
          You’ll need a mutual accountability partner to send an invitation.
        </p>
      )}
      {partners.length > 0 && (
        <form
          className="space-y-2"
          onSubmit={(event) => {
            event.preventDefault();
            if (busy || !partners.some(row=>row.partner_id===partner) || !workouts.isSuccess || !workouts.data.some(row=>row.id===workout)) return;
            void change(() =>
              supabase.rpc("member_workout_invitation_send", {
                p_owner: userId,
                p_partner: partner,
                p_workout: workout,
              }),
            );
          }}
        >
          <label className="block">
            Partner
            <select
              className="field block"
              value={partner}
              required
              disabled={busy}
              onChange={(event) => setPartner(event.target.value)}
            >
              <option value="">Choose partner</option>
              {partners.map((row) => (
                <option key={row.partner_id} value={row.partner_id}>
                  {row.partner_name}
                </option>
              ))}
            </select>
          </label>
          <label className="block">
            Find a workout
            <input
              className="field block"
              type="search"
              disabled={busy}
              value={search}
              maxLength={80}
              onChange={(event) => {
                setSearch(event.target.value);
                setWorkout("");
              }}
            />
          </label>
          <label className="block">
            Public workout
            <select
              className="field block"
              value={workout}
              required
              disabled={busy || workouts.isPending}
              onChange={(event) => setWorkout(event.target.value)}
            >
              <option value="">Choose workout</option>
              {(workouts.data ?? []).map((row) => (
                <option key={row.id} value={row.id!}>
                  {row.title}
                </option>
              ))}
            </select>
          </label>
          {workouts.isError && (
            <button
              type="button"
              className="btn btn-outline"
              onClick={() => void workouts.refetch()}
            >
              Retry loading workouts
            </button>
          )}
          <button
            className="btn btn-primary"
            disabled={busy || !partners.some(row=>row.partner_id===partner) || !workout || !workouts.isSuccess}
          >
            Send workout invitation
          </button>
        </form>
      )}
      {invitations.isPending && <p role="status">Loading invitations…</p>}
      {invitations.isError && (
        <button
          type="button"
          className="btn btn-outline"
          onClick={() => void invitations.refetch()}
        >
          Retry loading invitations
        </button>
      )}
      {invitations.isSuccess && invitations.data.length === 0 && (
        <p>No invitations yet.</p>
      )}
      {invitations.isSuccess &&
        invitations.data.map((invite) => (
          <article
            className="space-y-2 rounded border border-border p-3"
            key={invite.id}
          >
            <p className="text-sm">
              {invite.incoming ? "From" : "To"} {invite.partner_name} ·{" "}
              {invite.state}
            </p>
            <Link
              className="font-medium underline"
              to="/on-demand"
              search={{ v: invite.workout_id }}
            >
              {invite.workout_title}
            </Link>
            {invite.incoming &&
              invite.state === "pending" &&
              accepting !== invite.id && (
                <div className="flex flex-wrap gap-2">
                  <button
                    type="button"
                    className="btn btn-primary"
                    disabled={busy}
                    onClick={() => {
                      setAccepting(invite.id);
                      setTime("");
                    }}
                  >
                    Choose my workout time
                  </button>
                  <button
                    type="button"
                    className="btn btn-outline"
                    disabled={busy}
                    onClick={() =>
                      void change(() =>
                        supabase.rpc("member_workout_invitation_respond", {
                          p_owner: userId,
                          p_invite: invite.id,
                          p_accept: false,
                        }),
                      )
                    }
                  >
                    Decline
                  </button>
                </div>
              )}
            {invite.incoming &&
              invite.state === "pending" &&
              accepting === invite.id && (
                <form
                  className="flex flex-wrap items-end gap-2"
                  onSubmit={(event) => {
                    event.preventDefault();
                    const date = readLocalCalendarDate(time);
                    if (!date || date.getTime() < Date.now() - 60_000) {
                      toast.error("Choose a valid future local time.");
                      return;
                    }
                    void change(
                      () =>
                        supabase.rpc("member_workout_invitation_respond", {
                          p_owner: userId,
                          p_invite: invite.id,
                          p_accept: true,
                          p_starts_at: date.toISOString(),
                        }),
                      date,
                    );
                  }}
                >
                  <label>
                    My private workout time
                    <input
                      className="field block"
                      type="datetime-local"
                      required
                      disabled={busy}
                      value={time}
                      onChange={(event) => setTime(event.target.value)}
                    />
                  </label>
                  <button className="btn btn-primary" disabled={busy}>
                    Accept and add to calendar
                  </button>
                  <button
                    type="button"
                    className="btn btn-outline"
                    disabled={busy}
                    onClick={() => setAccepting(null)}
                  >
                    Back
                  </button>
                </form>
              )}
            {!invite.incoming &&
              ["pending", "accepted"].includes(invite.state) && (
                <button
                  type="button"
                  className="btn btn-outline"
                  disabled={busy}
                  onClick={() =>
                    void change(() =>
                      supabase.rpc("member_workout_invitation_withdraw", {
                        p_owner: userId,
                        p_invite: invite.id,
                      }),
                    )
                  }
                >
                  Withdraw invitation
                </button>
              )}
          </article>
        ))}
    </div>
  );
}
