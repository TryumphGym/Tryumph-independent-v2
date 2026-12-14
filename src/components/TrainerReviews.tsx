import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useState } from "react";
import { z } from "zod";
import { supabase } from "@/integrations/supabase/client";
import { ReportContent } from "./ReportContent";

const reviewPage = z.object({
  reviews: z.array(z.object({
    id: z.string().uuid(),
    stars: z.number().int().min(1).max(5),
    text: z.string(),
    reply: z.string().nullable(),
    can_reply: z.boolean(),
  })).max(20),
  can_submit: z.boolean(),
  has_more: z.boolean(),
});

export function TrainerReviews({
  trainerId,
  viewerId,
}: {
  trainerId: string;
  viewerId: string | null;
}) {
  const queryClient = useQueryClient();
  const scope = ["trainer-reviews", trainerId, viewerId];
  const [cursors, setCursors] = useState<string[]>([]);
  const [stars, setStars] = useState(5);
  const [text, setText] = useState("");
  const [replyTo, setReplyTo] = useState<string>();
  const [reply, setReply] = useState("");
  const cursor = cursors.at(-1);
  const listing = useQuery({
    queryKey: [...scope, cursor],
    gcTime: 0,
    retry: false,
    queryFn: async ({ signal }) => {
      const { data, error } = await supabase
        .rpc("read_trainer_reviews", {
          p_trainer: trainerId,
          ...(cursor ? { p_before: cursor } : {}),
        })
        .abortSignal(signal);
      if (error) throw error;
      return reviewPage.parse(data);
    },
  });
  const mutation = useMutation({
    mutationFn: async (
      detail:
        | { kind: "review"; stars: number; text: string }
        | { kind: "reply"; id: string; text: string },
    ) => {
      const auth = await supabase.auth.getUser();
      if (auth.error || !viewerId || auth.data.user?.id !== viewerId)
        throw new Error("Account changed");
      const result =
        detail.kind === "review"
          ? await supabase.rpc("submit_trainer_review", {
              p_trainer: trainerId,
              p_stars: detail.stars,
              p_text: detail.text,
            })
          : await supabase.rpc("reply_to_trainer_review", {
              p_review: detail.id,
              p_text: detail.text,
            });
      if (result.error) throw result.error;
    },
    onSuccess: async (_, detail) => {
      if (detail.kind === "review") {
        setText("");
        setCursors([]);
      } else {
        setReply("");
        setReplyTo(undefined);
      }
      await queryClient.invalidateQueries({ queryKey: scope });
    },
  });
  const current = listing.isSuccess ? listing.data : undefined;
  return (
    <section
      className="card space-y-4 p-5"
      aria-labelledby="trainer-reviews-heading"
    >
      <h2 id="trainer-reviews-heading" className="text-xl font-bold">
        Trainer reviews
      </h2>
      <p className="text-sm text-muted-foreground">
        Members can share one public review after verified participation. The
        review appears without your name.
      </p>
      {listing.isPending && <p role="status">Loading trainer reviews…</p>}
      {listing.isError && (
        <div className="flex flex-wrap items-center gap-2">
          <p role="alert">Could not load trainer reviews.</p>
          <button
          type="button"
          className="btn btn-outline"
          onClick={() => void listing.refetch()}
        >
          Retry loading reviews
          </button>
        </div>
      )}
      {viewerId && current?.can_submit && (
        <form
          className="space-y-2"
          onSubmit={(event) => {
            event.preventDefault();
            mutation.mutate({ kind: "review", stars, text: text.trim() });
          }}
        >
          <label className="block">
            Rating
            <select
              className="field"
              value={stars}
              onChange={(event) => setStars(Number(event.currentTarget.value))}
            >
              {[5, 4, 3, 2, 1].map((rating) => (
                <option key={rating} value={rating}>
                  {rating} of 5
                </option>
              ))}
            </select>
          </label>
          <label className="block">
            Public review
            <textarea
              className="field"
              maxLength={2000}
              value={text}
              onChange={(event) => setText(event.currentTarget.value)}
              required
            />
          </label>
          <button
            className="btn btn-primary"
            disabled={mutation.isPending || !text.trim()}
          >
            Post review
          </button>
        </form>
      )}
      {mutation.isError && (
        <p role="alert">
          Could not save your feedback. Refresh and check your eligibility
          before retrying.
        </p>
      )}
      {mutation.isSuccess && <p role="status">Feedback saved.</p>}
      {current && current.reviews.length === 0 && (
        <p>No verified reviews on this page.</p>
      )}
      {current?.reviews.map((review) => (
        <article key={review.id} className="space-y-2 rounded border p-3">
          <p className="text-sm font-medium">
            {review.stars} of 5 · Verified participant
          </p>
          <p className="whitespace-pre-wrap break-words">{review.text}</p>
          {review.reply && (
            <div className="border-l pl-3">
              <p className="text-sm font-medium">Trainer response</p>
              <p className="whitespace-pre-wrap break-words">{review.reply}</p>
            </div>
          )}
          {viewerId === trainerId && review.can_reply && replyTo !== review.id && (
            <button
              type="button"
              className="btn btn-outline"
              disabled={mutation.isPending}
              onClick={() => {
                setReplyTo(review.id);
                setReply("");
              }}
            >
              Respond to review
            </button>
          )}
          {viewerId === trainerId && review.can_reply && replyTo === review.id && (
            <form
              className="space-y-2"
              onSubmit={(event) => {
                event.preventDefault();
                mutation.mutate({
                  kind: "reply",
                  id: review.id,
                  text: reply.trim(),
                });
              }}
            >
              <label className="block">
                Public response
                <textarea
                  className="field"
                  maxLength={2000}
                  value={reply}
                  onChange={(event) => setReply(event.currentTarget.value)}
                  required
                />
              </label>
              <button
                className="btn btn-primary"
                disabled={mutation.isPending || !reply.trim()}
              >
                Post response
              </button>
              <button
                type="button"
                className="btn btn-ghost"
                disabled={mutation.isPending}
                onClick={() => setReplyTo(undefined)}
              >
                Cancel
              </button>
            </form>
          )}
          {viewerId && (
            <ReportContent
              targetType="trainer_review"
              targetId={review.id}
              label="Report review or response"
            />
          )}
        </article>
      ))}
      {!!current && (!!cursor || current.has_more) && (
        <nav aria-label="Trainer review pages" className="flex gap-2">
          <button
            type="button"
            className="btn btn-outline"
            disabled={!cursor}
            onClick={() => setCursors((pages) => pages.slice(0, -1))}
          >
            Newer reviews
          </button>
          <button
            type="button"
            className="btn btn-outline"
            disabled={!current.has_more}
            onClick={() => {
              const last = current.reviews.at(-1);
              if (last) setCursors((pages) => [...pages, last.id]);
            }}
          >
            Older reviews
          </button>
        </nav>
      )}
    </section>
  );
}
