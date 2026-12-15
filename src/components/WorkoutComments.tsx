import { useQuery } from "@tanstack/react-query";
import { useEffect, useRef, useState, type FormEvent } from "react";
import { useUserId } from "@/lib/community";
import { supabase } from "@/integrations/supabase/client";

export function WorkoutComments({ videoId }: { videoId?: string }) {
  const viewer = useUserId();
  return <ViewerComments key={`${viewer}:${videoId}`} viewer={viewer} videoId={videoId} />;
}

function ViewerComments({ viewer, videoId }: { viewer: string | null; videoId: string | undefined }) {
  const [saving, setSaving] = useState(false);
  const [message, setMessage] = useState<{ text: string; failed: boolean }>();
  const lock = useRef(false);
  const mounted = useRef(true);
  useEffect(() => {
    mounted.current = true;
    return () => { mounted.current = false; };
  }, []);
  const discussion = useQuery({
    queryKey: ["workout-discussion", viewer, videoId],
    enabled: !!viewer,
    gcTime: 0,
    retry: false,
    queryFn: async ({ signal }) => {
      if (!viewer) throw new Error("Account required");
      const videos = supabase.from("trainer_videos").select("id").eq("user_id", viewer);
      const result = await (videoId ? videos.eq("id", videoId) : videos).abortSignal(signal);
      if (result.error) throw result.error;
      const owned = result.data.map((video) => video.id);
      if (!videoId && !owned.length) return { owned, rows: [] };
      const comments = supabase.from("workout_comments").select("*")
        .order("created_at", { ascending: false }).limit(100);
      const rows = await (videoId ? comments.eq("video_id", videoId) : comments.in("video_id", owned))
        .abortSignal(signal);
      if (rows.error) throw rows.error;
      return { owned, rows: rows.data };
    },
  });
  const items = discussion.isSuccess ? discussion.data : undefined;

  async function handleSubmit(
    event: FormEvent<HTMLFormElement>,
    action: (fields: FormData) => PromiseLike<{ error: unknown }>,
    success: string,
  ) {
    event.preventDefault();
    if (!viewer || !items || lock.current) return;
    const form = event.currentTarget;
    const fields = new FormData(form);
    lock.current = true;
    setSaving(true);
    setMessage(undefined);
    try {
      const { data, error } = await supabase.auth.getUser();
      if (error || data.user?.id !== viewer || !mounted.current) throw new Error("Account changed");
      const result = await action(fields);
      if (result.error) throw result.error;
      if (!mounted.current) return;
      form.reset();
      await discussion.refetch();
      if (mounted.current) setMessage({ text: success, failed: false });
    } catch {
      if (mounted.current) setMessage({ text: "Could not complete the discussion action. Check your access and try again.", failed: true });
    } finally {
      lock.current = false;
      if (mounted.current) setSaving(false);
    }
  }

  return (
    <section className="card min-w-0 space-y-3 p-4" aria-label="Workout discussion">
      <h3 className="text-xl font-bold">Workout discussion</h3>
      <p className="text-sm">
        Commenting requires this trainer’s Trybe membership and current workout
        access. Premium discussions follow the same access rules as their
        workouts. Please keep medical advice and sensitive personal details out of comments.
      </p>
      {!viewer && <p>Sign in and join the trainer’s free Trybe to participate.</p>}
      {viewer && discussion.isPending && <p role="status">Loading workout discussion…</p>}
      {discussion.isError && (
        <div role="alert" className="space-y-2">
          <p>Workout discussion unavailable.</p>
          <button className="btn btn-outline" type="button" disabled={discussion.isFetching}
            onClick={() => void discussion.refetch()}>Retry workout discussion</button>
        </div>
      )}
      {message && <p role={message.failed ? "alert" : "status"}>{message.text}</p>}
      {items && <>
        {!items.rows.length && <p>No comments to show.</p>}
        {videoId && <form className="space-y-2" onSubmit={(event) => void handleSubmit(event,
          (fields) => supabase.rpc("save_workout_comment", { p_video: videoId, p_text: String(fields.get("text")) }),
          "Comment posted.")}>
          <label className="block">Your comment
            <textarea name="text" className="field" maxLength={1000} required />
          </label>
          <button type="submit" className="btn btn-outline" disabled={saving}>Post comment</button>
        </form>}
        {items.rows.map((comment) => (
          <article key={comment.id} className="min-w-0 space-y-2 rounded border p-3">
            <strong className="break-words [overflow-wrap:anywhere]">
              {comment.author_name}{comment.parent_id ? " · reply" : ""}{comment.hidden ? " · hidden" : ""}
            </strong>
            <p className="whitespace-pre-wrap break-words [overflow-wrap:anywhere]">{comment.text}</p>
            {items.owned.includes(comment.video_id) && <details className="space-y-3">
              <summary className="cursor-pointer font-medium">Discussion actions</summary>
              {!comment.parent_id && !comment.hidden && <form className="space-y-2" onSubmit={(event) => void handleSubmit(event,
                (fields) => supabase.rpc("save_workout_comment", {
                  p_video: comment.video_id, p_text: String(fields.get("text")), p_parent: comment.id,
                }), "Reply published.")}>
                <label className="block">Reply
                  <textarea name="text" className="field" maxLength={1000} required />
                </label>
                <button type="submit" className="btn btn-outline" disabled={saving}>Reply</button>
              </form>}
              <form className="space-y-2" onSubmit={(event) => void handleSubmit(event,
                (fields) => supabase.rpc("moderate_workout_comment", {
                  p_id: comment.id, p_hidden: !comment.hidden, p_reason: String(fields.get("reason")),
                }), comment.hidden ? "Comment restored." : "Comment hidden.")}>
                <label className="block">Moderation reason
                  <input name="reason" className="field" minLength={3} maxLength={500} required />
                </label>
                <button type="submit" className="btn btn-outline" disabled={saving}>{comment.hidden ? "Restore" : "Hide"}</button>
              </form>
            </details>}
          </article>
        ))}
      </>}
    </section>
  );
}
