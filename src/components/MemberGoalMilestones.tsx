import { useQuery } from "@tanstack/react-query";
import { useId, useRef, useState } from "react";
import { supabase } from "@/integrations/supabase/client";

export function MemberGoalMilestones({
  userId,
  goalId,
  goalTitle,
}: {
  userId: string;
  goalId: string;
  goalTitle: string;
}) {
  const heading = useId();
  const [title, setTitle] = useState("");
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");
  const [failed, setFailed] = useState(false);
  const updating = useRef(false);
  const pending = useRef<{ id: string; title: string } | null>(null);
  const milestones = useQuery({
    queryKey: ["member-goal-milestones", userId, goalId],
    gcTime: 0,
    retry: false,
    queryFn: async ({ signal }) => {
      const result = await supabase
        .from("member_goal_milestones")
        .select("id,title,completed")
        .eq("user_id", userId)
        .eq("goal_id", goalId)
        .order("created_at")
        .order("id")
        .abortSignal(signal);
      if (result.error) throw result.error;
      return result.data;
    },
  });

  async function change(
    request: () => PromiseLike<{ error: unknown }>,
    success: string,
    onSaved?: () => void,
  ) {
    if (updating.current) return;
    updating.current = true;
    setBusy(true);
    setMessage("");
    setFailed(false);
    try {
      const result = await request();
      if (result.error) throw result.error;
      onSaved?.();
      setMessage(success);
      await milestones.refetch();
    } catch {
      setFailed(true);
    } finally {
      updating.current = false;
      setBusy(false);
    }
  }

  return (
    <section
      aria-labelledby={heading}
      className="space-y-3 rounded border border-border p-3"
    >
      <h3 id={heading} className="font-semibold">
        Milestones for {goalTitle}
      </h3>
      <form
        className="flex flex-wrap items-end gap-2"
        onSubmit={(event) => {
          event.preventDefault();
          const trimmed = title.trim();
          if (!trimmed || busy) return;
          const entry =
            pending.current?.title === trimmed
              ? pending.current
              : { id: crypto.randomUUID(), title: trimmed };
          pending.current = entry;
          void change(
            () =>
              supabase
                .from("member_goal_milestones")
                .upsert(
                  { ...entry, user_id: userId, goal_id: goalId },
                  { onConflict: "user_id,goal_id,id", ignoreDuplicates: true },
                ),
            "Milestone added.",
            () => {
              pending.current = null;
              setTitle("");
            },
          );
        }}
      >
        <label className="grid gap-1">
          New milestone
          <input
            className="field"
            required
            maxLength={120}
            value={title}
            disabled={busy}
            onChange={(event) => setTitle(event.currentTarget.value)}
          />
        </label>
        <button
          className="btn btn-primary"
          type="submit"
          disabled={busy || !title.trim()}
        >
          Add milestone
        </button>
      </form>
      {milestones.isPending && <p role="status">Loading milestones…</p>}
      {milestones.isError && (
        <button
          type="button"
          className="btn btn-outline"
          onClick={() => void milestones.refetch()}
        >
          Retry milestones
        </button>
      )}
      {milestones.isSuccess && !milestones.data.length && (
        <p>No milestones yet.</p>
      )}
      {milestones.isSuccess && milestones.data.length > 0 && (
        <ul className="space-y-2">
          {milestones.data.map((item) => (
            <li
              key={item.id}
              className="flex flex-wrap items-center justify-between gap-2"
            >
              <label className="flex items-center gap-2">
                <input
                  type="checkbox"
                  checked={item.completed}
                  disabled={busy}
                  onChange={(event) => {
                    const completed = event.currentTarget.checked;
                    void change(
                      () =>
                        supabase
                          .from("member_goal_milestones")
                          .update({ completed })
                          .eq("user_id", userId)
                          .eq("goal_id", goalId)
                          .eq("id", item.id)
                          .select("id")
                          .single(),
                      completed
                        ? "Milestone completed."
                        : "Milestone reopened.",
                    );
                  }}
                />
                <span className="break-words">{item.title}</span>
              </label>
              <button
                type="button"
                className="btn btn-outline"
                disabled={busy}
                aria-label={`Delete milestone ${item.title}`}
                onClick={() => {
                  if (!window.confirm("Delete this milestone?")) return;
                  void change(
                    () =>
                      supabase
                        .from("member_goal_milestones")
                        .delete()
                        .eq("user_id", userId)
                        .eq("goal_id", goalId)
                        .eq("id", item.id)
                        .select("id")
                        .single(),
                    "Milestone deleted.",
                  );
                }}
              >
                Delete
              </button>
            </li>
          ))}
        </ul>
      )}
      {message && <p role="status">{message}</p>}
      {failed && (
        <p role="alert">Could not save the milestone change. Try again.</p>
      )}
    </section>
  );
}
