import { useQuery } from "@tanstack/react-query";
import { useEffect, useRef, useState } from "react";
import { supabase } from "@/integrations/supabase/client";
import { useUserId } from "@/lib/community";
import { DiscoveryFilters } from "./DiscoveryFilters";

export function TrainerFocusEditor() {
  const owner = useUserId();
  return owner ? <FocusForOwner key={owner} owner={owner} /> : null;
}

function FocusForOwner({ owner }: { owner: string }) {
  const [draft, setDraft] = useState<string[]>();
  const [saving, setSaving] = useState(false);
  const [feedback, setFeedback] = useState<{ message: string; error?: true }>();
  const lock = useRef(false);
  const mounted = useRef(true);
  useEffect(() => {
    mounted.current = true;
    return () => { mounted.current = false; };
  }, []);
  const profile = useQuery({
    queryKey: ["trainer-public-focus", owner],
    gcTime: 0,
    retry: false,
    queryFn: async ({ signal }) => {
      const result = await supabase.from("profiles").select("focus_tags")
        .eq("id", owner).abortSignal(signal).single();
      if (result.error || !result.data) throw new Error("Focus labels unavailable");
      return result.data.focus_tags;
    },
  });
  async function save() {
    if (!draft || !profile.isSuccess || profile.isFetching || lock.current) return;
    lock.current = true;
    setSaving(true);
    setFeedback(undefined);
    try {
      const auth = await supabase.auth.getUser();
      if (auth.error || auth.data.user?.id !== owner || !mounted.current)
        throw new Error("Account changed");
      const saved = await supabase.from("profiles").update({ focus_tags: draft })
        .eq("id", owner).select("id").single();
      if (saved.error || saved.data?.id !== owner) throw new Error("Profile not updated");
      if (!mounted.current) return;
      setDraft(undefined);
      await profile.refetch();
      if (mounted.current) setFeedback({ message: "Public focus labels saved." });
    } catch {
      if (mounted.current) setFeedback({ error: true, message: "Could not save public focus labels. Your selections are still here. Try again." });
    } finally {
      lock.current = false;
      if (mounted.current) setSaving(false);
    }
  }

  return (
    <section className="card my-5 min-w-0 space-y-3 p-4 sm:p-5" aria-label="Public areas of focus">
      <h2 className="font-bold">Public self-described areas of focus</h2>
      <p className="text-sm">These labels help people find your work. They do not verify your qualifications.</p>
      {profile.isPending && <p role="status">Loading your public focus labels…</p>}
      {profile.isError && <div role="alert" className="space-y-2">
        <p>Could not load your public focus labels.</p>
        <button type="button" className="btn btn-outline" disabled={profile.isFetching}
          onClick={() => void profile.refetch()}>Retry focus labels</button>
      </div>}
      {profile.isSuccess && <>
        <fieldset className="min-w-0" disabled={saving || profile.isFetching}>
          <legend className="sr-only">Edit public focus labels</legend>
          <DiscoveryFilters editor value={draft ?? profile.data} onChange={setDraft} />
        </fieldset>
        <button type="button" className="btn btn-primary" disabled={!draft || saving || profile.isFetching}
          onClick={() => void save()}>{saving ? "Saving…" : "Save focus labels"}</button>
      </>}
      {feedback && <p role={feedback.error ? "alert" : "status"}>{feedback.message}</p>}
    </section>
  );
}
