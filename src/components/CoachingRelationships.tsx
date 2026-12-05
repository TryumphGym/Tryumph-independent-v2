import { useQuery, useQueryClient } from "@tanstack/react-query";
import { Link } from "@tanstack/react-router";
import { useEffect, useState } from "react";
import { toast } from "sonner";
import { z } from "zod";
import { supabase } from "@/integrations/supabase/client";
import { CoachingFeedbackComposer } from "./CoachingFeedback";

type Scope = "goal" | "workout_history";
const labels: Record<Scope, string> = {
  goal: "Current fitness goal",
  workout_history: "Manually logged workouts",
};
const scopes = ["goal", "workout_history"] as const;
const progressSchema = z.union([
  z.object({ goal: z.string().nullable() }),
  z.object({
    workouts: z.array(z.object({ title: z.string(), logged_at: z.string() })),
  }),
]);

function useRelationships(userId: string) {
  return useQuery({
    queryKey: ["coaching-relationships", userId],
    gcTime: 0,
    retry: false,
    refetchInterval: 5000,
    queryFn: async ({ signal }) => {
      const result = await supabase
        .rpc("list_coaching_relationships")
        .abortSignal(signal);
      if (result.error) throw result.error;
      return result.data;
    },
  });
}

export function CoachingRequest({
  userId,
  trainerId,
}: {
  userId: string;
  trainerId: string;
}) {
  const queryClient = useQueryClient();
  const [busy, setBusy] = useState(false);
  const { data: relationships } = useRelationships(userId);
  const existing = relationships?.find((row) => row.other_id === trainerId);

  async function requestRelationship() {
    setBusy(true);
    try {
      const { error } = await supabase.rpc("request_coaching_relationship", {
        p_trainer: trainerId,
      });
      if (error) throw error;
      await queryClient.invalidateQueries({
        queryKey: ["coaching-relationships", userId],
      });
      toast.success("Coaching request sent");
    } catch {
      toast.error("Could not request this coaching relationship.");
    } finally {
      setBusy(false);
    }
  }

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
                    {labels[row.scope as Scope] ?? "Shared progress"} viewed on{" "}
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

export function CoachingRelationships({
  userId,
  trainer = false,
}: {
  userId: string;
  trainer?: boolean;
}) {
  const query = useRelationships(userId);
  const [working, setWorking] = useState(false);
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
    (selection.scope === "goal"
      ? current.share_goal
      : current.share_workout_history);
  const visible = canView ? selection : null;

  useEffect(() => {
    if (!canView) setSelection(null);
  }, [canView]);

  async function update(action: () => PromiseLike<{ error: unknown }>) {
    setWorking(true);
    try {
      const { error } = await action();
      if (error) throw error;
      await query.refetch();
    } catch {
      toast.error("Could not update this coaching relationship.");
    } finally {
      setWorking(false);
    }
  }

  async function view(memberId: string, scope: Scope) {
    setWorking(true);
    setSelection(null);
    try {
      const { data, error } = await supabase.rpc("read_coaching_progress", {
        p_member: memberId,
        p_scope: scope,
      });
      if (error) throw error;
      const progress = progressSchema.parse(data);
      setSelection({ memberId, scope, progress });
      void query.refetch();
    } catch {
      toast.error(
        "That member has not shared this progress or access was withdrawn.",
      );
    } finally {
      setWorking(false);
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
          : "Your progress is private by default. Share each item separately after a trainer accepts. You can stop sharing or end a relationship any time."}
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
                    supabase.rpc("accept_coaching_relationship", {
                      p_member: row.other_id,
                    }),
                  )
                }
              >
                Accept request
              </button>
            )}
            {row.state === "active" &&
              scopes.map((scope) => {
                const shared =
                  scope === "goal" ? row.share_goal : row.share_workout_history;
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
                          supabase.rpc("set_coaching_progress_permission", {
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
                  supabase.rpc("end_coaching_relationship", {
                    p_other: row.other_id,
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
              ) : (
                <ul className="list-inside list-disc">
                  {visible.progress.workouts.map((entry, index) => (
                    <li key={index}>
                      {entry.title} ·{" "}
                      {new Date(entry.logged_at).toLocaleDateString()}
                    </li>
                  ))}
                </ul>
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
