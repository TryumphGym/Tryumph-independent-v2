import { useQuery, useQueryClient } from "@tanstack/react-query";
import { Link } from "@tanstack/react-router";
import { useEffect, useRef, useState } from "react";
import { toast } from "sonner";
import { z } from "zod";
import { supabase } from "@/integrations/supabase/client";
import { CoachSharedPhotos } from "./PrivatePhotoSharing";
import { CoachingFeedbackComposer } from "./CoachingFeedback";

const journalScopes = [
  "weight",
  "body_measurement",
  "strength",
  "endurance",
] as const;
type JournalScope = (typeof journalScopes)[number];
const scopes = ["goal", "fitness_goals", "workout_history", "core_observations", ...journalScopes] as const;
type Scope = (typeof scopes)[number];
const labels: Record<Scope, string> = {
  goal: "Current fitness goal",
  fitness_goals: "All fitness goal titles and completion marks (including future goals)",
  workout_history: "Manually logged workouts",
  core_observations: "Diastasis recti measurements and dates only",
  weight: "Weight history",
  body_measurement: "Body measurements",
  strength: "Strength history",
  endurance: "Endurance history",
};
const journalEntry = z.object({
  measured_on: z.iso.date(),
  label: z.string(),
  value: z.number(),
  repetitions: z.number().nullable(),
  minutes: z.number().nullable(),
});
const progressSchema = z.union([
  z.object({ goal: z.string().nullable() }),
  z.object({ goals:z.array(z.object({title:z.string(),completed:z.boolean()})) }),
  z.object({
    workouts: z.array(z.object({ title: z.string(), logged_at: z.string() })),
  }),
  z.object({ entries: z.array(journalEntry) }),
  z.object({ core: z.array(z.object({
    observed_on: z.iso.date(),
    above_cm: z.number().nullable(),
    at_cm: z.number().nullable(),
    below_cm: z.number().nullable(),
  })).max(50) }),
]);

const amount = new Intl.NumberFormat(undefined, { maximumFractionDigits: 3 });

function JournalEntries({
  scope,
  entries,
}: {
  scope: JournalScope;
  entries: z.infer<typeof journalEntry>[];
}) {
  if (!entries.length) return <p>No entries in this journal.</p>;
  return (
    <ul className="list-inside list-disc">
      {entries.map((entry, index) => {
        const value = amount.format(entry.value);
        const detail = {
          weight: `${value} kg`,
          body_measurement: `${entry.label.replaceAll("_", " ")} · ${value} cm`,
          strength: `${entry.label} · ${value} kg · ${entry.repetitions} repetitions`,
          endurance: `${value} km · ${entry.minutes} min`,
        }[scope];
        return (
          <li key={`${entry.measured_on}:${index}`}>
            <time dateTime={entry.measured_on}>
              {new Date(`${entry.measured_on}T00:00:00`).toLocaleDateString()}
            </time>{" "}
            · {detail}
          </li>
        );
      })}
    </ul>
  );
}

function useRelationships(userId: string) {
  return useQuery({
    queryKey: ["coaching-relationships", userId],
    gcTime: 0,
    retry: false,
    refetchInterval: 5000,
    queryFn: async ({ signal }) => {
      const result = await supabase
        .rpc("list_coaching_permissions_for_account",{p_owner:userId})
        .abortSignal(signal);
      if (result.error) throw result.error;
      return result.data;
    },
  });
}

export function CoachingRequest(props:{userId:string;trainerId:string}){
  return <CoachingRequestForAccount key={props.userId+":"+props.trainerId} {...props}/>;
}
function CoachingRequestForAccount({userId,trainerId}:{userId:string;trainerId:string}) {
  const queryClient = useQueryClient();
  const [busy, setBusy] = useState(false);
  const requestLock=useRef(false);
  const relationshipQuery=useRelationships(userId);
  const relationships=relationshipQuery.isSuccess?relationshipQuery.data:[];
  const existing = relationships?.find((row) => row.other_id === trainerId);

  async function requestRelationship() {
    if(requestLock.current||!relationshipQuery.isSuccess)return;
    requestLock.current=true;setBusy(true);
    try {
      const { error } = await supabase.rpc("change_coaching_relationship_for_account", {
        p_owner:userId,p_other:trainerId,p_action:"request",
      });
      if (error) throw error;
      await queryClient.invalidateQueries({queryKey:["coaching-relationships",userId]},{throwOnError:true});
      toast.success("Coaching request sent");
    } catch {
      toast.error("Could not request this coaching relationship.");
    } finally {
      requestLock.current=false;setBusy(false);
    }
  }

  if (relationshipQuery.isPending)return <p role="status">Checking coaching relationship…</p>;
  if (relationshipQuery.isError)return <p role="alert">Coaching relationship unavailable. <button type="button" onClick={()=>void relationshipQuery.refetch()}>Retry relationship</button></p>;
  if (existing) {
    return (
      <Link className="btn btn-outline" to="/account">
        Manage coaching relationship
      </Link>
    );
  }
  return (
    <div className="flex flex-wrap items-center gap-3">
      <button
        type="button"
        className="btn btn-outline"
        disabled={busy}
        onClick={() => void requestRelationship()}
      >
        Request coaching relationship
      </button>
      <p className="text-xs text-muted-foreground">
        You choose what to share if the trainer accepts. A request does not book
        a session.
      </p>
    </div>
  );
}

function CoachingAccessHistory({ userId }: { userId: string }) {
  const [open, setOpen] = useState(false);
  const history = useQuery({
    queryKey: ["coaching-progress-access", userId],
    enabled: open,
    gcTime: 0,
    retry: false,
    queryFn: async ({ signal }) => {
      const result = await supabase
        .from("coaching_progress_access_log")
        .select("id,scope,accessed_at")
        .eq("member_id", userId)
        .order("accessed_at", { ascending: false })
        .limit(20)
        .abortSignal(signal);
      if (result.error) throw result.error;
      return result.data;
    },
  });

  return (
    <details onToggle={(event) => setOpen(event.currentTarget.open)}>
      <summary className="cursor-pointer font-medium">
        Coaching access history
      </summary>
      {open && (
        <div className="mt-2 space-y-2 text-sm">
          {history.isPending && <p role="status">Loading access history…</p>}
          {history.isError && (
            <button
              type="button"
              className="btn btn-outline"
              onClick={() => void history.refetch()}
            >
              Retry loading access history
            </button>
          )}
          {history.isSuccess &&
            (history.data.length ? (
              <ul
                aria-label="Recent coaching progress access"
                className="space-y-1"
              >
                {history.data.map((row) => (
                  <li key={row.id}>
                    {row.scope==="progress_photo"?"Shared progress photo":labels[row.scope as Scope] ?? "Shared progress"} viewed on{" "}
                    <time dateTime={row.accessed_at}>
                      {new Date(row.accessed_at).toLocaleString()}
                    </time>
                  </li>
                ))}
              </ul>
            ) : (
              <p>No coaching progress views yet.</p>
            ))}
        </div>
      )}
    </details>
  );
}

export function CoachingRelationships(props:{userId:string;trainer?:boolean}) {
  return <RelationshipPanel key={props.userId+":"+Boolean(props.trainer)} {...props}/>;
}
function RelationshipPanel({
  userId,
  trainer = false,
}: {
  userId: string;
  trainer?: boolean;
}) {
  const query = useRelationships(userId);
  const [working, setWorking] = useState(false);
  const actionLock=useRef(false);
  const mounted=useRef(true);
  useEffect(()=>{mounted.current=true;return()=>{mounted.current=false;};},[]);
  const [selection, setSelection] = useState<{
    memberId: string;
    scope: Scope;
    progress: z.infer<typeof progressSchema>;
  } | null>(null);
  const relationships = query.isError ? [] : (query.data ?? []);
  const current = relationships.find(
    (row) => row.other_id === selection?.memberId,
  );
  const canView =
    !!selection &&
    current?.state === "active" &&
    current.shared_scopes.includes(selection.scope);
  const visible = canView ? selection : null;

  useEffect(() => {
    if (!canView) setSelection(null);
  }, [canView]);

  async function update(action: () => PromiseLike<{ error: unknown }>) {
    if(actionLock.current||!query.isSuccess)return;
    actionLock.current=true;setWorking(true);
    try {
      const { error } = await action();
      if (error) throw error;
      const r=await query.refetch();if(r.isError)throw r.error;
    } catch {
      if(mounted.current)toast.error("Could not confirm this coaching relationship update. Refresh before retrying.");
    } finally {
      actionLock.current=false;if(mounted.current)setWorking(false);
    }
  }

  async function view(memberId: string, scope: Scope) {
    if(actionLock.current||!query.isSuccess)return;
    actionLock.current=true;setWorking(true);
    setSelection(null);
    try {
      const { data, error } = await supabase.rpc("coaching_progress_for_account", {
        p_owner:userId,
        p_member: memberId,
        p_scope: scope,
      });
      if (error) throw error;
      const progress = progressSchema.parse(data);
      const refreshed = await query.refetch();
      const relationship = refreshed.data?.find(
        (row) => row.other_id === memberId,
      );
      if (
        refreshed.isError ||
        relationship?.state !== "active" ||
        !relationship.shared_scopes.includes(scope)
      ) {
        throw new Error("Coaching progress permission withdrawn");
      }
      if(mounted.current)setSelection({ memberId, scope, progress });
    } catch {
      if(mounted.current)toast.error(
        "That member has not shared this progress or access was withdrawn.",
      );
    } finally {
      actionLock.current=false;if(mounted.current)setWorking(false);
    }
  }

  return (
    <section
      className="card mb-6 space-y-3 p-5"
      aria-label="Coaching relationships"
    >
      <h2 className="text-lg font-semibold">
        {trainer ? "Coaching clients" : "Coaching relationships"}
      </h2>
      <p className="text-sm text-muted-foreground">
        {trainer
          ? "Members decide what you can view. Accepting a relationship does not promise coaching services."
          : "Your progress is private by default. Share each item separately after a trainer accepts. You can stop sharing or end a relationship any time. Blocking a trainer revokes progress permissions; unblocking does not restore them."}
      </p>
      {!trainer && <CoachingAccessHistory key={userId} userId={userId} />}
      {query.isPending && <p role="status">Loading relationships…</p>}
      {query.isError && (
        <button
          type="button"
          className="btn btn-outline"
          onClick={() => void query.refetch()}
        >
          Retry loading relationships
        </button>
      )}
      {query.isSuccess && relationships.length === 0 && (
        <p className="text-sm">No coaching relationships yet.</p>
      )}
      {relationships.map((row) => (
        <div key={row.other_id} className="rounded-lg border border-border p-3">
          <p className="font-medium">
            {row.other_name} ·{" "}
            {row.state === "pending" ? "Awaiting acceptance" : "Active"}
          </p>
          <div className="mt-2 flex flex-wrap items-center gap-2">
            {row.state === "pending" && trainer && (
              <button
                type="button"
                className="btn btn-primary"
                disabled={working}
                onClick={() =>
                  void update(() =>
                    supabase.rpc("change_coaching_relationship_for_account", {
                      p_owner:userId,p_other:row.other_id,p_action:"accept",
                    }),
                  )
                }
              >
                Accept request
              </button>
            )}
            {row.state === "active" &&
              scopes.map((scope) => {
                const shared = row.shared_scopes.includes(scope);
                return trainer ? (
                  <button
                    type="button"
                    className="btn btn-outline"
                    key={scope}
                    disabled={working || !shared}
                    onClick={() => void view(row.other_id, scope)}
                  >
                    View {labels[scope].toLowerCase()}
                  </button>
                ) : (
                  <label className="flex items-center gap-2" key={scope}>
                    <input
                      type="checkbox"
                      checked={shared}
                      disabled={working}
                      onChange={(event) => {
                        const enabled = event.target.checked;
                        void update(() =>
                          supabase.rpc("set_coaching_permission_for_account", {
                            p_owner:userId,
                            p_trainer: row.other_id,
                            p_scope: scope,
                            p_enabled: enabled,
                          }),
                        );
                      }}
                    />
                    {labels[scope]}
                  </label>
                );
              })}
            <button
              type="button"
              className="btn btn-outline"
              disabled={working}
              onClick={() => {
                if (selection?.memberId === row.other_id) setSelection(null);
                void update(() =>
                  supabase.rpc("change_coaching_relationship_for_account", {
                    p_owner:userId,p_other:row.other_id,p_action:"end",
                  }),
                );
              }}
            >
              {row.state === "pending"
                ? trainer
                  ? "Decline request"
                  : "Withdraw request"
                : "End relationship"}
            </button>
          </div>
          {trainer && row.state === "active" && <CoachSharedPhotos trainer={userId} member={row.other_id}/>}
          {trainer && row.state === "active" && (
            <CoachingFeedbackComposer
              key={`${userId}:${row.other_id}`}
              memberId={row.other_id}
            />
          )}
          {visible?.memberId === row.other_id && (
            <div className="mt-3 space-y-2">
              <h3 className="font-medium">{labels[visible.scope]}</h3>
              {"goal" in visible.progress ? (
                <p>{visible.progress.goal || "No goal entered."}</p>
              ) : "goals" in visible.progress ? (
                <><p className="text-xs text-muted-foreground">Up to 100 recent goal titles and completion marks. No associated metrics or notes are included.</p>{visible.progress.goals.length?<ul className="list-inside list-disc">{visible.progress.goals.map((g,i)=><li key={i}>{g.title} · {g.completed?"Marked complete":"In progress"}</li>)}</ul>:<p>No fitness goals entered.</p>}</>
              ) : "core" in visible.progress ? (
                <>
                  <p className="text-sm text-muted-foreground">
                    Member-recorded measurements for reference. Private notes and symptoms are
                    excluded. These observations do not establish a diagnosis or recovery.
                  </p>
                  {visible.progress.core.length ? (
                    <ul className="list-inside list-disc">
                      {visible.progress.core.map((entry, index) => (
                        <li key={`${entry.observed_on}:${index}`}>
                          <time dateTime={entry.observed_on}>{entry.observed_on}</time>
                          {entry.above_cm !== null && ` · Above: ${amount.format(entry.above_cm)} cm`}
                          {entry.at_cm !== null && ` · At: ${amount.format(entry.at_cm)} cm`}
                          {entry.below_cm !== null && ` · Below: ${amount.format(entry.below_cm)} cm`}
                        </li>
                      ))}
                    </ul>
                  ) : <p>No shared measurements yet.</p>}
                </>
              ) : "workouts" in visible.progress ? (
                <ul className="list-inside list-disc">
                  {visible.progress.workouts.map((entry, index) => (
                    <li key={index}>
                      {entry.title} ·{" "}
                      {new Date(entry.logged_at).toLocaleDateString()}
                    </li>
                  ))}
                </ul>
              ) : (
                <JournalEntries
                  scope={visible.scope as JournalScope}
                  entries={visible.progress.entries}
                />
              )}
              <button
                type="button"
                className="btn btn-outline"
                onClick={() => setSelection(null)}
              >
                Close progress
              </button>
            </div>
          )}
        </div>
      ))}
    </section>
  );
}
