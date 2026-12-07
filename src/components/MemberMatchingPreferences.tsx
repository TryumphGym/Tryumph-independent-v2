import { useQuery } from "@tanstack/react-query";
import { useRef, useState } from "react";
import { supabase } from "@/integrations/supabase/client";

const fields = {
  gender: "Preferred gender",
  age_range: "Preferred adult age range",
  fitness_goals: "Fitness goals you would like to share in a partnership",
  lifestyle: "Lifestyle",
  availability: "Availability",
  fitness_ability: "Fitness ability",
  fitness_interests: "Fitness interests",
} as const;
type Preferences = Partial<Record<keyof typeof fields, string>>;

export function MemberMatchingPreferences({ userId }: { userId: string }) {
  return <Editor key={userId} userId={userId} />;
}

function Editor({ userId }: { userId: string }) {
  const [draft, setDraft] = useState<Preferences | null>(null);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");
  const [failed, setFailed] = useState(false);
  const lock = useRef(false);
  const query = useQuery({
    queryKey: ["private-matching-preferences", userId],
    gcTime: 0,
    retry: false,
    queryFn: async ({ signal }) => {
      const { data, error } = await supabase.rpc("read_member_matching_preferences",{p_owner:userId}).abortSignal(signal);
      if (error) throw error;
      return (data ?? {}) as Preferences;
    },
  });
  const values = draft ?? query.data ?? {};
  async function save(preferences: Preferences) {
    if (lock.current) return;
    lock.current = true;
    setBusy(true);
    setFailed(false);
    setMessage("");
    try {
      const cleaned: Preferences = {};
      for (const key of Object.keys(fields) as (keyof typeof fields)[]) {
        const value=preferences[key]?.trim();
        if(value) cleaned[key]=value;
      }
      const { error } = await supabase.rpc("save_member_matching_preferences", { p_owner:userId,p_preferences: cleaned });
      if (error) throw error;
      const refreshed=await query.refetch();
      if(refreshed.isError) throw refreshed.error;
      setDraft(cleaned);
      setMessage(Object.keys(cleaned).length>0 ? "Preferences saved privately." : "Preferences removed.");
    } catch {
      setFailed(true);
    } finally {
      lock.current = false;
      setBusy(false);
    }
  }
  return (
    <section className="card mb-6 space-y-3 p-5" aria-label="Private accountability matching preferences">
      <h2 className="text-lg font-semibold">Accountability matching preferences</h2>
      <p className="text-sm text-muted-foreground">All answers are optional. They are private and do not appear on your profile. These private answers are not used by the voluntary directory. Its optional public interest is selected separately. Avoid including contact details or medical information.</p>
      {query.isPending && <p role="status">Loading preferences…</p>}
      {query.isError && <button type="button" className="btn btn-outline" onClick={() => void query.refetch()}>Retry preferences</button>}
      {query.isSuccess && <form className="space-y-3" onSubmit={event => { event.preventDefault(); void save(values); }}>
        <fieldset disabled={busy} className="grid gap-3 sm:grid-cols-2">
          {(Object.keys(fields) as (keyof typeof fields)[]).map(key => (
            <label key={key} className="grid gap-1">
              {fields[key]} (optional)
              <input className="field" maxLength={160} value={values[key] ?? ""} onChange={event => {
                setDraft({ ...values, [key]: event.currentTarget.value });
                setMessage("");
              }} />
            </label>
          ))}
          <button className="btn btn-primary" type="submit">Save private preferences</button>
          <button className="btn btn-outline" type="button" onClick={() => void save({})}>Remove all preferences</button>
        </fieldset>
      </form>}
      {message && <p role="status">{message}</p>}
      {failed && <p role="alert">Could not save preferences. Try again.</p>}
    </section>
  );
}
