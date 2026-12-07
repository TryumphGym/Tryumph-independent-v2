import {LiveReservationSharing,SharedLiveReservations} from "./LiveReservationSharing";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { Link } from "@tanstack/react-router";
import { useRef, useState } from "react";
import {
  asLocalCalendarInput,
  MAX_WEEKLY_OCCURRENCES,
  weeklyCalendarDates,
} from "@/lib/member-calendar";
import { MemberPartnerGoals } from "./MemberPartnerGoals";
import { MemberWorkoutInvitations } from "./MemberWorkoutInvitations";
import { toast } from "sonner";
import { supabase } from "@/integrations/supabase/client";

const activityLabels: Record<string, string> = {
  plan: "Personal plan",
  partner_plan: "Shared partner plan",
  live: "Live reservation",
  partner_live: "Partner’s live reservation",
  private: "Private appointment",
};
export function MemberFitnessCalendar({ userId }: { userId: string }) {
  return <FitnessCalendar key={userId} userId={userId} />;
}

function FitnessCalendar({ userId }: { userId: string }) {
  const queryClient = useQueryClient();
  const [month, setMonth] = useState(() => {
    const now = new Date();
    return new Date(now.getFullYear(), now.getMonth(), 1);
  });
  const [title, setTitle] = useState("");
  const [time, setTime] = useState("");
  const [occurrences, setOccurrences] = useState(1);
  const [editing, setEditing] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [showInvitations, setShowInvitations] = useState(false);
  const pendingPlan = useRef<{ fingerprint: string; ids: string[] } | null>(null);
  const updating = useRef(false);
  const monthStart = month.toISOString();
  const monthEnd = new Date(
    month.getFullYear(),
    month.getMonth() + 1,
    1,
  ).toISOString();
  const programFrom = asLocalCalendarInput(monthStart).slice(0, 10);
  const programUntil = asLocalCalendarInput(monthEnd).slice(0, 10);
  const programCalendar = useQuery({
    queryKey: ["private-program-calendar", userId, programFrom, programUntil],
    gcTime: 0,
    retry: false,
    queryFn: async ({ signal }) => {
      const result = await supabase.rpc("list_member_program_calendar", { p_owner:userId,p_from: programFrom, p_until: programUntil }).abortSignal(signal);
      if (result.error) throw result.error;
      return result.data;
    },
  });
  const reminders = useQuery({
    queryKey:["member-calendar-reminders",userId],gcTime:0,retry:false,
    queryFn:async({signal})=>{
      const result=await supabase.rpc("list_member_calendar_reminders",{p_owner:userId}).abortSignal(signal);
      if(result.error)throw result.error;
      return result.data;
    },
  });
  const privacy = useQuery({
    queryKey:["member-live-privacy",userId],gcTime:0,retry:false,
    queryFn:async({signal})=>{
      const result=await supabase.rpc("my_live_privacy_overrides",{p_owner:userId}).abortSignal(signal);
      if(result.error)throw result.error;
      return result.data;
    },
  });
  const calendar = useQuery({
    queryKey: ["member-calendar", userId, monthStart, monthEnd],
    gcTime: 0,
    retry: false,
    refetchInterval: 5000,
    queryFn: async ({ signal }) => {
      const result = await supabase
        .rpc("list_member_calendar", {
          p_from: monthStart,
          p_until: monthEnd,
        })
        .abortSignal(signal);
      if (result.error) throw result.error;
      return result.data;
    },
  });
  const partners = useQuery({
    queryKey: ["member-calendar-partners", userId],
    gcTime: 0,
    retry: false,
    refetchInterval: 5000,
    queryFn: async ({ signal }) => {
      const result = await supabase
        .rpc("member_calendar_partners")
        .abortSignal(signal);
      if (result.error) throw result.error;
      return result.data;
    },
  });
  function clearEditor() {
    pendingPlan.current = null;
    setOccurrences(1);
    setEditing(null);
    setTitle("");
    setTime("");
  }
  async function update(
    action: () => PromiseLike<{ error: unknown }>,
    success?: () => void,
  ) {
    if (updating.current) return;
    updating.current = true;
    setBusy(true);
    try {
      const { error } = await action();
      if (error) throw error;
      const selection = { queryKey: ["member-calendar", userId] };
      await queryClient.cancelQueries(selection);
      success?.();
      await queryClient.invalidateQueries(selection);
      await queryClient.invalidateQueries({queryKey:["member-live-privacy",userId]});
      await queryClient.invalidateQueries({queryKey:["member-calendar-reminders",userId]});
    } catch {
      toast.error("Could not update this calendar activity.");
    } finally {
      updating.current = false;
      setBusy(false);
    }
  }
  function save() {
    if (!time || !title.trim() || updating.current) return;
    const dates = weeklyCalendarDates(time, editing ? 1 : occurrences);
    if (!dates) {
      toast.error("Choose a local time that exists on every planned date.");
      return;
    }
    const trimmedTitle = title.trim();
    const date = dates[0];
    const timestamps = dates.map((occurrence) => occurrence.toISOString());
    const fingerprint = JSON.stringify([trimmedTitle, timestamps]);
    const ids = editing
      ? [editing]
      : pendingPlan.current?.fingerprint === fingerprint
        ? pendingPlan.current.ids
        : dates.map(() => crypto.randomUUID());
    const firstId = ids[0];
    if (!firstId) return;
    pendingPlan.current = { fingerprint, ids };
    void update(
      () =>
        ids.length === 1
          ? supabase.rpc("save_member_calendar_plan", {
              p_id: firstId,
              p_title: trimmedTitle,
              p_starts_at: date.toISOString(),
            })
          : supabase.rpc("save_member_calendar_series", {
              p_ids: ids,
              p_title: trimmedTitle,
              p_starts: timestamps,
            }),
      () => {
        clearEditor();
        setMonth(new Date(date.getFullYear(), date.getMonth(), 1));
      },
    );
  }

  return (
    <section className="card mb-6 space-y-4 p-5" aria-label="Fitness calendar">
      <h2 className="text-lg font-semibold">Fitness calendar</h2>
      <p className="text-sm text-muted-foreground">
        Dates use your device’s time zone. Plans start private. Adding a plan
        doesn’t reserve a class or log a workout. Repeating creates separate
        occurrences that you can edit or remove individually.
      </p>
      {partners.isSuccess && partners.data.length > 0 && (
        <Link to="/trybes" hash="trybe-messages" className="btn btn-outline">
          Message your accountability partners
        </Link>
      )}
      <details
        className="rounded border border-border p-3"
        onToggle={(event) => setShowInvitations(event.currentTarget.open)}
      >
        <summary className="cursor-pointer font-medium">
          Workout invitations
        </summary>
        {showInvitations && (
          <MemberWorkoutInvitations
            userId={userId}
            partners={partners.isSuccess ? partners.data : []}
            onPlanned={(date) =>
              setMonth(new Date(date.getFullYear(), date.getMonth(), 1))
            }
          />
        )}
      </details>
      <SharedLiveReservations viewer={userId}/>
      <MemberPartnerGoals owner={userId} partners={partners.isSuccess?partners.data:[]}/>
      <form
        className="flex flex-wrap items-end gap-2"
        onSubmit={(event) => {
          event.preventDefault();
          save();
        }}
      >
        <label className="flex flex-col gap-1">
          Activity
          <input
            className="field"
            maxLength={120}
            required
            value={title}
            disabled={busy}
            onChange={(event) => setTitle(event.target.value)}
          />
        </label>
        <label className="flex flex-col gap-1">
          Local date and time
          <input
            className="field"
            type="datetime-local"
            required
            value={time}
            disabled={busy}
            onChange={(event) => setTime(event.target.value)}
          />
        </label>
        {!editing && (
          <label className="flex flex-col gap-1">
            Repeat weekly
            <select
              className="field"
              value={occurrences}
              disabled={busy}
              onChange={(event) => setOccurrences(Number(event.currentTarget.value))}
            >
              <option value={1}>Does not repeat</option>
              {Array.from({ length: MAX_WEEKLY_OCCURRENCES - 1 }, (_, index) => (
                <option key={index + 2} value={index + 2}>
                  {index + 2} occurrences
                </option>
              ))}
            </select>
          </label>
        )}
        <button className="btn btn-primary" disabled={busy}>
          {editing ? "Save changes" : occurrences > 1 ? "Add private plans" : "Add private plan"}
        </button>
        {editing && (
          <button
            type="button"
            className="btn btn-outline"
            disabled={busy}
            onClick={clearEditor}
          >
            Cancel edit
          </button>
        )}
      </form>
      <div className="flex flex-wrap items-center justify-between gap-2">
        <button
          type="button"
          className="btn btn-outline"
          aria-label="Previous month"
          onClick={() =>
            setMonth(new Date(month.getFullYear(), month.getMonth() - 1, 1))
          }
        >
          Previous
        </button>
        <h3 className="font-medium">
          {month.toLocaleDateString(undefined, {
            month: "long",
            year: "numeric",
          })}
        </h3>
        <button
          type="button"
          className="btn btn-outline"
          aria-label="Next month"
          onClick={() =>
            setMonth(new Date(month.getFullYear(), month.getMonth() + 1, 1))
          }
        >
          Next
        </button>
      </div>
      <section className="space-y-2 rounded border border-border p-3" aria-label="Private program activities">
        <h3 className="font-medium">Program activities</h3>
        <p className="text-sm text-muted-foreground">Suggested training days based on your enrollment date (UTC) and program order. These are not bookings or confirmed workout dates. Completion reflects your saved program progress.</p>
        {programCalendar.isPending && <p role="status">Loading program activities…</p>}
        {programCalendar.isError && <button type="button" className="btn btn-outline" onClick={() => void programCalendar.refetch()}>Retry program activities</button>}
        {programCalendar.isSuccess && (programCalendar.data.length ? (
          <ul className="space-y-2">{programCalendar.data.map(activity => (
            <li key={`${activity.edition_id}:${activity.step_id}`} className="rounded border border-border p-2 break-words">
              <time dateTime={activity.activity_day}>{activity.activity_day}</time> · {activity.completed ? "Completed" : "Suggested"}
              <p className="font-medium">{activity.workout_title}</p>
              <p className="text-sm">{activity.program_title}</p>
            </li>
          ))}</ul>
        ) : <p>No program activities scheduled for this month.</p>)}
        <Link to="/programs" className="btn btn-outline">Open Programs directory and library</Link>
        <button type="button" className="btn btn-outline" disabled={programCalendar.isFetching} onClick={()=>void programCalendar.refetch()}>Refresh program activities</button>
      </section>
      {calendar.isPending && <p role="status">Loading calendar…</p>}
      {calendar.isError && (
        <button
          type="button"
          className="btn btn-outline"
          onClick={() => void calendar.refetch()}
        >
          Retry loading calendar
        </button>
      )}
      {calendar.isSuccess && !calendar.data.length && (
        <p>No activities this month.</p>
      )}
      {calendar.isSuccess &&
        calendar.data.map((entry) => (
          <div
            key={`${entry.kind}:${entry.id}`}
            className="space-y-2 rounded-lg border border-border p-3"
          >
            <p className="text-sm">
              {activityLabels[entry.kind]}
              {entry.owner_name ? ` · ${entry.owner_name}` : ""}
            </p>
            <p className="font-medium">{entry.title}</p>
            <p>
              <time dateTime={entry.starts_at}>
                {new Date(entry.starts_at).toLocaleString()}
              </time>
              {entry.status === "cancelled"
                ? " · Cancelled"
                : entry.status === "on_hold"
                  ? " · On hold"
                  : ""}
            </p>
            {entry.workout_id && (
              <Link
                to="/on-demand"
                search={{ v: entry.workout_id }}
                className="btn btn-outline"
              >
                Open workout
              </Link>
            )}
            {(entry.kind === "partner_live" || entry.kind === "live") &&
              entry.status !== "cancelled" && Date.parse(entry.starts_at) > Date.now() && (
              <Link to="/live" search={{ classId: entry.id }} className="btn btn-outline">
                {entry.kind === "partner_live" ? "View this live class" : "View your reserved class"}
              </Link>
            )}
            {entry.kind === "live" && entry.status !== "cancelled" && new Date(entry.starts_at).getTime()>=Date.now() && (
              <div className="space-y-2 rounded border p-3 text-sm">
                {privacy.isPending?<p role="status">Loading reservation privacy…</p>:privacy.isError?<p role="alert">Reservation privacy unavailable. <button type="button" className="underline" onClick={()=>void privacy.refetch()}>Retry privacy</button></p>:<label className="flex items-start gap-2"><input type="checkbox" disabled={busy} checked={privacy.data.some(row=>row.session_id===entry.id)} onChange={e=>{const value=e.currentTarget.checked;void update(()=>supabase.rpc("set_my_live_reservation_private",{p_owner:userId,p_session:entry.id,p_private:value}));}}/>Keep this reservation private</label>}
                <p className="text-xs text-muted-foreground">This overrides account-wide partner sharing for this class and withdraws individual friend and Trybe shares. Unchecking restores your existing partner sharing preferences, not the withdrawn individual shares.</p>
                {privacy.isSuccess&&<LiveReservationSharing owner={userId} session={entry.id} privateReservation={privacy.data.some(row=>row.session_id===entry.id)}/>}
              </div>
            )}
            {entry.kind === "plan" && (
              <>
                <div className="flex gap-2">
                  <button
                    type="button"
                    className="btn btn-outline"
                    disabled={busy}
                    onClick={() => {
                      setEditing(entry.id);
                      setTitle(entry.title);
                      setTime(asLocalCalendarInput(entry.starts_at));
                    }}
                  >
                    Edit plan
                  </button>
                  <button
                    type="button"
                    className="btn btn-outline"
                    disabled={busy}
                    onClick={() => {
                      if (
                        !window.confirm(
                          "Remove this plan from your calendar and your partners’ calendars?",
                        )
                      )
                        return;
                      void update(
                        () =>
                          supabase.rpc("delete_member_calendar_plan", {
                            p_id: entry.id,
                          }),
                        () => {
                          if (editing === entry.id) clearEditor();
                        },
                      );
                    }}
                  >
                    Delete plan
                  </button>
                </div>
                {new Date(entry.starts_at).getTime()>Date.now() && <div className="space-y-1">
                  {reminders.isPending?<p role="status">Loading reminder settings…</p>:reminders.isError?<p role="alert">Reminders unavailable. <button type="button" className="underline" onClick={()=>void reminders.refetch()}>Retry reminders</button></p>:<label className="block text-sm">Private inbox reminder<select className="field" disabled={busy} value={reminders.data.find(r=>r.plan_id===entry.id)?.lead_minutes??0} onChange={e=>{const minutes=Number(e.currentTarget.value);void update(()=>supabase.rpc("set_member_calendar_reminder",{p_owner:userId,p_plan:entry.id,p_minutes:minutes}));}}>{[[0,"Off"],[15,"15 minutes before"],[30,"30 minutes before"],[60,"1 hour before"]].map(([value,label])=><option key={value} value={value}>{label}</option>)}</select></label>}
                  <p className="text-xs text-muted-foreground">Optional, private in-app reminder. Quiet hours apply; reminders may arrive later within the selected window or be skipped. No email or push notification is sent.</p>
                </div>}
                {partners.isSuccess && partners.data.length > 0 && (
                  <fieldset className="space-y-1" disabled={busy}>
                    <legend className="text-sm font-medium">
                      Share this plan with mutual partners
                    </legend>
                    {partners.data.map((partner) => (
                      <label
                        key={partner.partner_id}
                        className="flex items-center gap-2"
                      >
                        <input
                          type="checkbox"
                          checked={entry.shared_with.includes(
                            partner.partner_id,
                          )}
                          onChange={(event) => {
                            const enabled = event.target.checked;
                            void update(() =>
                              supabase.rpc("share_member_calendar_plan", {
                                p_plan: entry.id,
                                p_partner: partner.partner_id,
                                p_enabled: enabled,
                              }),
                            );
                          }}
                        />
                        {partner.partner_name}
                      </label>
                    ))}
                  </fieldset>
                )}
              </>
            )}
          </div>
        ))}
    </section>
  );
}
