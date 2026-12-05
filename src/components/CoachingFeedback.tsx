import { useQuery } from "@tanstack/react-query";
import { Link } from "@tanstack/react-router";
import { useRef, useState, type FormEvent } from "react";
import { toast } from "sonner";
import { supabase } from "@/integrations/supabase/client";

const kinds = {
  feedback: "Progress feedback",
  goal: "Suggested fitness goal",
  workout: "Workout recommendation",
  program: "Program recommendation",
} as const;
type Kind = keyof typeof kinds;

function ComposerFields({ memberId }: { memberId: string }) {
  const [kind, setKind] = useState<Kind>("feedback");
  const [body, setBody] = useState("");
  const [filter, setFilter] = useState("");
  const [target, setTarget] = useState("");
  const [sending, setSending] = useState(false);
  const request = useRef<{ id: string; payload: string } | null>(null);
  const recommendation = kind === "workout" || kind === "program";
  const resources = useQuery({
    queryKey: ["coaching-recommendation-catalog", kind, filter],
    enabled: recommendation,
    queryFn: async ({ signal }) => {
      if (kind !== "workout" && kind !== "program") return [];
      const view =
        kind === "workout" ? "public_workout_catalog" : "discoverable_programs";
      const query = supabase
        .from(view)
        .select("id,title")
        .order("title")
        .limit(30);
      if (filter.trim()) query.ilike("title", `%${filter.trim()}%`);
      const result = await query.abortSignal(signal);
      if (result.error) throw result.error;
      return result.data.flatMap(({ id, title }) =>
        id && title ? [{ id, title }] : [],
      );
    },
  });

  async function send(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const message = body.trim();
    if (sending || !message || (recommendation && !target)) return;
    const payload = {
      p_member: memberId,
      p_kind: kind,
      p_body: message,
      ...(recommendation ? { p_target: target } : {}),
    };
    const fingerprint = JSON.stringify(payload);
    if (request.current?.payload !== fingerprint) {
      request.current = { id: crypto.randomUUID(), payload: fingerprint };
    }
    setSending(true);
    try {
      const { error } = await supabase.rpc("send_coaching_feedback", {
        ...payload,
        p_id: request.current.id,
      });
      if (error) throw error;
      request.current = null;
      setBody("");
      setTarget("");
      toast.success("Coaching feedback sent");
    } catch {
      toast.error(
        "Could not send. Check the relationship and selected content, then retry.",
      );
    } finally {
      setSending(false);
    }
  }

  return (
    <form className="mt-3 space-y-3" onSubmit={(event) => void send(event)}>
      <fieldset className="space-y-3" disabled={sending}>
        <label className="block text-sm">
          Type
          <select
            className="field mt-1"
            value={kind}
            onChange={(event) => {
              setKind(event.target.value as Kind);
              setTarget("");
              setFilter("");
            }}
          >
            {Object.entries(kinds).map(([value, label]) => (
              <option key={value} value={value}>
                {label}
              </option>
            ))}
          </select>
        </label>
        {recommendation && (
          <>
            <label className="block text-sm">
              Search the {kind === "workout" ? "workout" : "program"} catalog
              <input
                className="field mt-1"
                value={filter}
                maxLength={80}
                onChange={(event) => {
                  setFilter(event.target.value);
                  setTarget("");
                }}
              />
            </label>
            <label className="block text-sm">
              Select {kind === "workout" ? "a workout" : "a program"}
              <select
                className="field mt-1"
                value={target}
                disabled={!resources.data?.length}
                onChange={(event) => setTarget(event.target.value)}
              >
                <option value="">Choose an item</option>
                {resources.data?.map((item) => (
                  <option key={item.id} value={item.id}>
                    {item.title}
                  </option>
                ))}
              </select>
            </label>
            {resources.isPending && <p role="status">Loading catalog…</p>}
            {resources.isError && (
              <button
                type="button"
                className="btn btn-outline"
                onClick={() => void resources.refetch()}
              >
                Retry catalog
              </button>
            )}
            {resources.isSuccess && !resources.data.length && (
              <p className="text-sm">No matching items.</p>
            )}
          </>
        )}
        <label className="block text-sm">
          Private note
          <textarea
            className="field mt-1"
            value={body}
            onChange={(event) => setBody(event.target.value)}
            maxLength={1200}
            required
          />
        </label>
        <button
          className="btn btn-primary"
          type="submit"
          disabled={!body.trim() || (recommendation && !target)}
        >
          {sending ? "Sending…" : "Send to member"}
        </button>
      </fieldset>
    </form>
  );
}

export function CoachingFeedbackComposer({ memberId }: { memberId: string }) {
  const [open, setOpen] = useState(false);
  return (
    <details
      className="mt-3"
      onToggle={(event) => setOpen(event.currentTarget.open)}
    >
      <summary className="cursor-pointer text-sm font-medium">
        Send coaching feedback
      </summary>
      {open && <ComposerFields key={memberId} memberId={memberId} />}
    </details>
  );
}

export function CoachingFeedbackInbox({ userId }: { userId: string }) {
  const inbox = useQuery({
    queryKey: ["coaching-feedback-inbox", userId],
    gcTime: 0,
    retry: false,
    refetchInterval: 30_000,
    queryFn: async ({ signal }) => {
      const result = await supabase
        .rpc("coaching_feedback_inbox")
        .abortSignal(signal);
      if (result.error) throw result.error;
      return result.data;
    },
  });
  return (
    <section
      id="coaching-feedback"
      className="card mb-6 space-y-3 p-5"
      aria-labelledby="coaching-feedback-heading"
    >
      <h2 id="coaching-feedback-heading" className="text-lg font-semibold">
        Coaching feedback
      </h2>
      {inbox.isPending && <p role="status">Loading coaching feedback…</p>}
      {inbox.isError && (
        <button
          type="button"
          className="btn btn-outline"
          onClick={() => void inbox.refetch()}
        >
          Retry loading coaching feedback
        </button>
      )}
      {inbox.isSuccess && !inbox.data.length && (
        <p className="text-sm">No coaching feedback yet.</p>
      )}
      {inbox.isSuccess &&
        inbox.data.map((note) => (
          <article key={note.id} className="space-y-1 rounded-lg border p-3">
            <h3 className="font-medium">
              {kinds[note.kind as Kind] ?? "Coaching update"}
            </h3>
            <p className="text-sm text-muted-foreground">
              {note.trainer_name} ·{" "}
              <time dateTime={note.created_at}>
                {new Date(note.created_at).toLocaleDateString()}
              </time>
            </p>
            <p className="whitespace-pre-wrap break-words text-sm">
              {note.body}
            </p>
            {note.target_id && note.kind === "workout" && (
              <Link
                className="underline"
                to="/on-demand"
                search={{ v: note.target_id }}
              >
                {note.target_title ?? "View workout"}
              </Link>
            )}
            {note.target_id && note.kind === "program" && (
              <Link
                className="underline"
                to="/programs/$id"
                params={{ id: note.target_id }}
              >
                {note.target_title ?? "View program"}
              </Link>
            )}
            {!note.target_id &&
              (note.kind === "workout" || note.kind === "program") && (
                <p className="text-sm text-muted-foreground">
                  This recommendation is no longer listed.
                </p>
              )}
          </article>
        ))}
    </section>
  );
}
