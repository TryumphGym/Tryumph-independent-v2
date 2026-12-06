import { useEffect, useState } from "react";
import { supabase } from "@/integrations/supabase/client";
import type { TablesInsert } from "@/integrations/supabase/types";

const labels = {
  session_updates: "Session reminders and booking updates",
  poll_updates: "New polls in my Trybes",
  creator_updates: "Business and creator activity",
  subscriber_lives: "Subscriber-only live announcements",
  credential_updates: "Trainer certification reminders",
  friend_activity: "Friends' class activity",
  share_live_activity: "Share my class activity with mutual partners",
} as const;
type Preference = keyof typeof labels;
type Preferences = Record<Preference, boolean>;
const defaults: Preferences = {
  session_updates: true,
  poll_updates: false,
  creator_updates: true,
  subscriber_lives: false,
  credential_updates: true,
  friend_activity: false,
  share_live_activity: false,
};

export function NotificationPreferences({
  userId,
  trainer = false,
}: {
  userId: string;
  trainer?: boolean;
}) {
  const [value, setValue] = useState<Preferences | null>(null);
  const [busy, setBusy] = useState(false);
  const [loadError, setLoadError] = useState(false);
  const [attempt, setAttempt] = useState(0);
  const [result, setResult] = useState<"saved" | "error" | null>(null);

  useEffect(() => {
    let active = true;
    async function load() {
      const response = await supabase
        .from("notification_preferences")
        .select(
          "session_updates,poll_updates,creator_updates,subscriber_lives,credential_updates,friend_activity,share_live_activity",
        )
        .eq("user_id", userId)
        .maybeSingle();
      if (response.error) throw response.error;
      if (active) setValue({ ...defaults, ...response.data });
    }
    void load().catch(() => {
      if (active) setLoadError(true);
    });
    return () => {
      active = false;
    };
  }, [userId, attempt]);

  async function update(key: Preference, checked: boolean) {
    if (!value || busy) return;
    setBusy(true);
    setResult(null);
    try {
      const update: TablesInsert<"notification_preferences"> = {
        user_id: userId,
      };
      update[key] = checked;
      const response = await supabase
        .from("notification_preferences")
        .upsert(update, { defaultToNull: false });
      if (response.error) throw response.error;
      setValue({ ...value, [key]: checked });
      setResult("saved");
    } catch {
      setResult("error");
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="space-y-3">
      <h3 className="font-semibold">Notification preferences</h3>
      <p className="text-sm text-muted-foreground">
        Choose which optional updates to receive. Important account and safety
        notices remain accessible in your notification center.
      </p>
      {loadError ? (
        <p role="alert">
          Couldn't load notification preferences.{" "}
          <button
            type="button"
            className="underline"
            onClick={() => {
              setLoadError(false);
              setAttempt((previous) => previous + 1);
            }}
          >
            Retry
          </button>
        </p>
      ) : !value ? (
        <p role="status">Loading your settings…</p>
      ) : (
        <div className="grid gap-3 sm:grid-cols-2">
          {(Object.keys(labels) as Preference[])
            .filter((key) => trainer || key !== "credential_updates")
            .map((key) => (
              <label
                key={key}
                className="flex items-start gap-3 rounded-lg bg-secondary p-3 text-sm"
              >
                <input
                  type="checkbox"
                  className="mt-1"
                  disabled={busy}
                  checked={value[key]}
                  onChange={(event) => void update(key, event.target.checked)}
                />
                <span>{labels[key]}</span>
              </label>
            ))}
        </div>
      )}
      {result === "saved" && (
        <p role="status">Notification preferences saved.</p>
      )}
      {result === "error" && (
        <p role="alert">Couldn't save notification preferences.</p>
      )}
    </div>
  );
}
