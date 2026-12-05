import { useMutation, useQuery } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";

export const hiddenTrybePostsKey = (viewer: string, trybe?: string) =>
  trybe
    ? ["my-hidden-trybe-posts", viewer, trybe]
    : ["my-hidden-trybe-posts", viewer];

export function TrybeModeration({
  trybe,
  viewer,
  onRestored,
}: {
  trybe: string;
  viewer: string;
  onRestored: () => void;
}) {
  const hidden = useQuery({
    queryKey: hiddenTrybePostsKey(viewer, trybe),
    gcTime: 0,
    retry: false,
    queryFn: async ({ signal }) => {
      const result = await supabase
        .rpc("list_my_hidden_trybe_posts", {
          p_trybe: trybe,
        })
        .abortSignal(signal);
      if (result.error) throw result.error;
      return result.data;
    },
  });
  const restore = useMutation({
    mutationFn: async (postId: string) => {
      const { error } = await supabase.rpc("moderate_trybe_post", {
        p_post_id: postId,
        p_action: "hide",
        p_value: false,
      });
      if (error) throw error;
    },
    onSuccess: async () => {
      await hidden.refetch();
      onRestored();
    },
    onError: () => void hidden.refetch(),
  });
  return (
    <details className="card space-y-3 p-4">
      <summary className="cursor-pointer font-semibold">Hidden posts</summary>
      <p className="text-sm text-muted-foreground">
        Review posts you can restore in this Trybe.
      </p>
      {hidden.isPending && <p role="status">Loading hidden posts…</p>}
      {hidden.isError && (
        <p role="alert">
          Hidden posts could not load.{" "}
          <button
            type="button"
            className="underline"
            onClick={() => void hidden.refetch()}
          >
            Retry
          </button>
        </p>
      )}
      {restore.isError && (
        <p role="alert">
          This post could not be restored. It may require administrator review.
        </p>
      )}
      {restore.isSuccess && <p role="status">Post restored.</p>}
      {hidden.isSuccess && hidden.data.length === 0 && (
        <p>You have no hidden posts in this Trybe.</p>
      )}
      {hidden.isSuccess &&
        hidden.data.map((post) => (
          <div className="flex flex-wrap items-center gap-2" key={post.id}>
            <span>
              Post by {post.author_name} ·{" "}
              {new Date(post.hidden_at).toLocaleString()}
            </span>
            <button
              type="button"
              className="btn btn-outline"
              disabled={restore.isPending}
              aria-label={`Restore post by ${post.author_name}`}
              onClick={() => restore.mutate(post.id)}
            >
              Restore
            </button>
          </div>
        ))}
    </details>
  );
}
