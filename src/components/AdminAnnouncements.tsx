import { useEffect, useRef, useState } from "react";
import { supabase } from "@/integrations/supabase/client";

type Audience = "everyone" | "trainers" | "members";
export function AdminAnnouncements({ owner }: { owner: string }) {
  const [message, setMessage] = useState("");
  const [audience, setAudience] = useState<Audience>("everyone");
  const [busy, setBusy] = useState(false);
  const [feedback, setFeedback] = useState<{ message: string; error?: true }>();
  const pending = useRef(false);
  const mounted = useRef(true);
  useEffect(() => {
    mounted.current = true;
    return () => { mounted.current = false; };
  }, []);
  const limit = audience === "everyone" ? 2000 : 4000;
  const publish = async () => {
    const body = message.trim();
    if (pending.current || !body || body.length > limit) return;
    pending.current = true;
    setBusy(true);
    setFeedback(undefined);
    try {
      const auth = await supabase.auth.getUser();
      if (auth.error || auth.data.user?.id !== owner || !mounted.current)
        throw new Error("Account changed");
      const result = audience === "everyone"
        ? await supabase.rpc("publish_official_announcement", { p_body: body })
        : await supabase.rpc("publish_targeted_announcement", { p_body: body, p_audience: audience });
      if (result.error) throw result.error;
      if (mounted.current) {
        setMessage("");
        setFeedback({ message: `Announcement published to ${audience}.` });
      }
    } catch {
      if (mounted.current) setFeedback({
        error: true,
        message: "Publication could not be confirmed. Check the selected audience’s announcements before trying again.",
      });
    } finally {
      pending.current = false;
      if (mounted.current) setBusy(false);
    }
  };
  return (
    <section className="card min-w-0 space-y-3 p-4 sm:p-5">
      <h2 className="text-xl font-bold">Tryumph Gym announcements</h2>
      <p className="text-sm text-muted-foreground">
        Choose who sees this official update.
      </p>
      <form className="space-y-3" onSubmit={(event) => { event.preventDefault(); void publish(); }}>
      <fieldset disabled={busy} className="min-w-0 space-y-3">
      <legend className="sr-only">Announcement details</legend>
      <label className="block text-sm font-medium">
        Audience
        <select
          className="field mt-1"
          value={audience}
          onChange={(e) => setAudience(e.target.value as Audience)}
        >
          <option value="everyone">Everyone (public Trybe feed)</option>
          <option value="trainers">Trainers only</option>
          <option value="members">Members only</option>
        </select>
      </label>
      <label className="block text-sm font-medium">
      Announcement
      <textarea
        className="field mt-1 min-h-28"
        maxLength={limit}
        value={message}
        onChange={(e) => setMessage(e.target.value)}
        placeholder="Share an update from Tryumph Gym…"
      />
      </label>
      <p className="text-xs text-muted-foreground">
        {audience === "everyone"
          ? "Public announcement"
          : audience === "trainers"
            ? "Only authenticated, verified-role trainer accounts can read this message."
            : "Only authenticated regular members can read this message."}
      </p>
      <button
        className="btn btn-primary"
        type="submit"
        disabled={busy || !message.trim() || message.trim().length > limit}
      >
        {busy ? "Publishing…" : "Publish official announcement"}
      </button>
      {message.trim().length > limit && <p role="alert">Use at most {limit} characters for this audience.</p>}
      </fieldset>
      </form>
      {feedback && <p role={feedback.error ? "alert" : "status"}>{feedback.message}</p>}
    </section>
  );
}
