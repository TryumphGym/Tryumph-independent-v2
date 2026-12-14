import { useEffect, useRef, useState } from "react";
import { supabase } from "@/integrations/supabase/client";
import type { QuietHours } from "@/lib/notification-quiet-hours";
import type { TablesInsert } from "@/integrations/supabase/types";

const labels = {
  email_updates: "Email me a reminder when selected updates are available",
  weekly_progress_summary: "Weekly workout summary in my inbox",
  weekly_motivation: "Weekly encouragement in my inbox",
  weekly_partner_checkin: "Weekly accountability partner check-in reminder in my inbox",
  session_updates: "Session reminders and booking updates",
  followed_trainer_updates: "New classes from trainers you follow (up to one notice per trainer per day)",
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
  email_updates: false,
  weekly_progress_summary: false,
  weekly_motivation: false,
  weekly_partner_checkin: false,
  session_updates: true,
  followed_trainer_updates: true,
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
  return <PreferencesEditor key={userId} userId={userId} trainer={trainer}/>;
}
function PreferencesEditor({userId,trainer}:{userId:string;trainer:boolean}) {
  const lock=useRef(false);
  const [value, setValue] = useState<Preferences | null>(null);
  const [busy, setBusy] = useState(false);
  const [quiet, setQuiet] = useState<QuietHours>({
    quiet_start: null,
    quiet_end: null,
    quiet_timezone: null,
  });
  const [loadError, setLoadError] = useState(false);
  const [attempt, setAttempt] = useState(0);
  const [result, setResult] = useState<"saved" | "error" | null>(null);
  const [quietDirty,setQuietDirty]=useState(false);

  useEffect(() => {
    let active = true;
    async function load() {
      const response = await supabase
        .from("notification_preferences")
        .select(
          "email_updates,session_updates,followed_trainer_updates,poll_updates,creator_updates,subscriber_lives,credential_updates,friend_activity,share_live_activity,weekly_progress_summary,weekly_motivation,weekly_partner_checkin,quiet_start,quiet_end,quiet_timezone",
        )
        .eq("user_id", userId)
        .maybeSingle();
      if (response.error) throw response.error;
      if (active) {
        setValue({ ...defaults, ...response.data });
        if (response.data) {
          const { quiet_start, quiet_end, quiet_timezone } = response.data;
          setQuiet({ quiet_start, quiet_end, quiet_timezone });
        }
      }
    }
    void load().catch(() => {
      if (active) setLoadError(true);
    });
    return () => {
      active = false;
    };
  }, [userId, attempt]);

  async function update(key: Preference, checked: boolean) {
    if (!value || lock.current) return;
    lock.current=true;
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
      lock.current=false;
      setBusy(false);
    }
  }

  async function saveQuiet(enabled: boolean) {
    if(!value||lock.current)return;
    const zone = Intl.DateTimeFormat().resolvedOptions().timeZone;
    const settings = enabled
      ? { ...quiet, quiet_timezone: zone }
      : {
          quiet_start: null,
          quiet_end: null,
          quiet_timezone: null,
        };
    if (
      enabled &&
      (settings.quiet_start == null ||
        settings.quiet_end == null ||
        settings.quiet_start === settings.quiet_end)
    ) {
      setResult("error");
      return;
    }
    lock.current=true;
    setBusy(true);
    setResult(null);
    try {
      const response = await supabase
        .from("notification_preferences")
        .upsert({ user_id: userId, ...settings }, { defaultToNull: false });
      if (response.error) throw response.error;
      setQuiet(settings);
      setQuietDirty(false);
      setResult("saved");
      window.dispatchEvent(new Event("tryumph-notification-settings"));
    } catch {
      setResult("error");
    } finally {
      lock.current=false;
      setBusy(false);
    }
  }

  function asTime(minutes: number | null) {
    if (minutes == null) return "";
    return [Math.floor(minutes / 60), minutes % 60]
      .map((part) => String(part).padStart(2, "0"))
      .join(":");
  }

  function fromTime(time: string) {
    if (!/^([01][0-9]|2[0-3]):[0-5][0-9]$/.test(time)) return null;
    const [hour, minute] = time.split(":").map(Number);
    return (hour ?? 0) * 60 + (minute ?? 0);
  }

  return (
    <div className="space-y-3">
      <h3 className="font-semibold">Notification preferences</h3>
      <p className="text-sm text-muted-foreground">
        Choose which optional updates to receive. Important account and safety
        notices remain accessible in your notification center.
        Email uses your confirmed address and leaves private details in Tryumph.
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
            .filter((key) =>
              trainer
                ? !key.startsWith("weekly_")
                : key !== "credential_updates",
            )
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
      {value && (
        <form
          className="space-y-2"
          onSubmit={(event) => {
            event.preventDefault();
            void saveQuiet(true);
          }}
        >
          <h4 className="font-semibold">Quiet hours</h4>
          <p className="text-sm">
            Pause optional class alerts, personal calendar reminders and new weekly partner check-in reminders in your current device time zone. Existing inbox notices stay available.
          </p>
          {quiet.quiet_timezone && (
            <p className="text-sm">Saved time zone {quiet.quiet_timezone}</p>
          )}
          <div className="flex flex-wrap gap-2">
            <label>
              Start{" "}
              <input
                required
                type="time"
                disabled={busy}
                value={asTime(quiet.quiet_start)}
                onChange={(event) => {
                  setQuiet({...quiet,quiet_start:fromTime(event.currentTarget.value)});
                  setQuietDirty(true);
                  setResult(null);
                }}
              />
            </label>
            <label>
              End{" "}
              <input
                required
                type="time"
                disabled={busy}
                value={asTime(quiet.quiet_end)}
                onChange={(event) => {
                  setQuiet({...quiet,quiet_end:fromTime(event.currentTarget.value)});
                  setQuietDirty(true);
                  setResult(null);
                }}
              />
            </label>
          </div>
          {quietDirty&&<p role="status">Quiet hours have unsaved changes.</p>}
          <button
            type="submit"
            className="btn btn-outline"
            disabled={
              busy ||
              quiet.quiet_start == null ||
              quiet.quiet_end == null ||
              quiet.quiet_start === quiet.quiet_end
            }
          >
            Save quiet hours
          </button>
          {quiet.quiet_timezone && (
            <button
              type="button"
              className="btn btn-ghost"
              disabled={busy}
              onClick={() => void saveQuiet(false)}
            >
              Turn off quiet hours
            </button>
          )}
        </form>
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
