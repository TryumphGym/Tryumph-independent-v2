import { isNotificationQuiet, type QuietHours } from "@/lib/notification-quiet-hours";
import { useEffect, useRef, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { toast } from "sonner";
import { BellRing, X } from "lucide-react";
import { useStore } from "@/lib/store";
import { supabase } from "@/integrations/supabase/client";
import { useUserId } from "@/lib/community";

const DAYS = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];
const VAPID_PUBLIC = import.meta.env["VITE_VAPID_PUBLIC_KEY"];
const MARKS = [[10, "starts in 10 minutes"]] as const;

// Turns "Today · 7:00 PM" / "Tomorrow · 6:30 AM" / "Fri · 8:30 PM" into the next matching time.
export function parseWhen(when: string, now = new Date()): Date | null {
  const [day, time] = when.split("·").map((x) => x.trim());
  const m = time?.match(/(\d+):(\d+)\s*(AM|PM)/i);
  if (!day || !m) return null;
  let h = +m[1]! % 12;
  if (m[3]!.toUpperCase() === "PM") h += 12;
  const d = new Date(now);
  d.setHours(h, +m[2]!, 0, 0);
  if (day === "Tomorrow") d.setDate(d.getDate() + 1);
  else if (day !== "Today") {
    const idx = DAYS.indexOf(day.slice(0, 3));
    if (idx < 0) return null;
    let add = (idx - now.getDay() + 7) % 7;
    if (add === 0 && d < now) add = 7;
    d.setDate(d.getDate() + add);
  }
  return d;
}

function b64ToBytes(s: string) {
  const raw = atob(
    (s + "=".repeat((4 - (s.length % 4)) % 4))
      .replace(/-/g, "+")
      .replace(/_/g, "/"),
  );
  return Uint8Array.from(raw, (c) => c.charCodeAt(0));
}

export async function enablePush(
  userId: string,
): Promise<"ok" | "unsupported" | "new-tab" | "denied" | "error"> {
  if (
    !VAPID_PUBLIC ||
    !("serviceWorker" in navigator) ||
    !("PushManager" in window) ||
    typeof Notification === "undefined"
  )
    return "unsupported";
  if (window.top !== window.self) return "new-tab";
  const perm =
    Notification.permission === "granted"
      ? "granted"
      : await Notification.requestPermission();
  if (perm !== "granted") return "denied";
  const reg = await navigator.serviceWorker.register("/sw.js");
  await navigator.serviceWorker.ready;
  const sub =
    (await reg.pushManager.getSubscription()) ??
    (await reg.pushManager.subscribe({
      userVisibleOnly: true,
      applicationServerKey: b64ToBytes(VAPID_PUBLIC),
    }));
  const j = sub.toJSON() as {
    endpoint: string;
    keys: { p256dh: string; auth: string };
  };
  const identity = await supabase.auth.getUser();
  if (identity.error || identity.data.user?.id !== userId) return "error";
  const result = await supabase
    .from("push_subscriptions")
    .upsert({
      endpoint: j.endpoint,
      user_id: userId,
      p256dh: j.keys.p256dh,
      auth: j.keys.auth,
    });
  return result.error ? "error" : "ok";
}

function readFlag(key: string) {
  try { return localStorage.getItem(key); } catch { return null; }
}
function saveFlag(key: string, value: string) {
  try { localStorage.setItem(key, value); } catch { /* browser storage is optional */ }
}
function readFired(key: string): Set<string> {
  try {
    const values: unknown = JSON.parse(readFlag(key) ?? "[]");
    return new Set(Array.isArray(values) ? values.filter((entry): entry is string => typeof entry === "string") : []);
  } catch { return new Set(); }
}

export function ReminderWatcher() {
  const { s } = useStore();
  const me = useUserId();
  return me && s.signedIn && s.accountId === me ? <AccountReminders key={me} owner={me} /> : null;
}

function AccountReminders({ owner }: { owner: string }) {
  const { s } = useStore();
  const [ask, setAsk] = useState(false);
  const [enabling, setEnabling] = useState(false);
  const started = useRef(false);
  const mounted = useRef(true);
  useEffect(() => { mounted.current = true; return () => { mounted.current = false; }; }, []);
  const [preferences, setPreferences] = useState<{ quiet: QuietHours | null; enabled: boolean }>();
  useEffect(() => {
    let active = true;
    let revision = 0;
    const refresh = () => {
      const current = ++revision;
      setPreferences(undefined);
      void supabase.from("notification_preferences")
        .select("quiet_start,quiet_end,quiet_timezone,session_updates").eq("user_id", owner).maybeSingle()
        .then((response) => {
          if (active && current === revision && !response.error) {
            setPreferences({ quiet: response.data, enabled: response.data?.session_updates ?? true });
          }
        });
    };
    refresh();
    window.addEventListener("tryumph-notification-settings", refresh);
    return () => {
      active = false;
      window.removeEventListener("tryumph-notification-settings", refresh);
    };
  }, [owner]);

  const enabled = preferences?.enabled === true;
  const upcoming = useQuery({
    queryKey: ["live-reminder-classes", owner],
    enabled,
    gcTime: 0,
    refetchInterval: 60_000,
    retry: false,
    queryFn: async ({ signal }) => {
      const result = await supabase.rpc("my_live_reminder_classes", { p_owner: owner }).abortSignal(signal);
      if (result.error) throw result.error;
      return result.data;
    },
  });
  const lives = upcoming.isSuccess ? upcoming.data : undefined;
  const askKey = `tryumph-push-asked:${owner}`;
  useEffect(() => {
    if (enabled && VAPID_PUBLIC && lives?.length && typeof Notification !== "undefined"
      && Notification.permission !== "denied" && !readFlag(askKey)) setAsk(true);
  }, [askKey, enabled, lives]);

  // New-live alerts from Trybes the member joined.
  const joined = s.extra.joinedTrybes;
  useEffect(() => {
    if (!enabled || joined.length === 0) return;
    let active = true;
    const check = async () => {
      const seenKey = `tryumph-live-seen:${owner}`;
      const since =
        readFlag(seenKey) ??
        new Date(Date.now() - 86400000).toISOString();
      const { data } = await supabase
        .from("posts")
        .select("id,text,author_name,created_at")
        .eq("kind", "New live")
        .in("trybe", joined)
        .gt("created_at", since)
        .order("created_at");
      if (!active) return;
      for (const p of isNotificationQuiet(preferences?.quiet) ? [] : data ?? []) {
        toast(`${p.author_name.split(" ")[0]} scheduled a live`, {
          description: p.text,
        });

      }
      if (data?.length)
        saveFlag(seenKey, data[data.length - 1]!.created_at);
    };
    void check();
    const t = setInterval(check, 60000);
    return () => { active = false; clearInterval(t); };
  }, [owner, enabled, joined, preferences]);

  useEffect(() => {
    if (!enabled || !lives?.length) return;
    const fireKey = `tryumph-fired:${owner}`;
    const fired = readFired(fireKey);
    const tick = () => {
      const now = new Date();
      for (const l of lives) {
        const at = new Date(l.starts_at);
        const mins = (at.getTime() - now.getTime()) / 60000;
        for (const [mark, label] of MARKS) {
          const key = `${l.id}-${l.starts_at}-${mark}`;
          if (mins <= mark && mins > mark - 2 && !fired.has(key)) {
            fired.add(key);
            if (!isNotificationQuiet(preferences?.quiet, now)) toast(`🔔 ${l.title} ${label}`);
          }
        }
      }
      saveFlag(fireKey, JSON.stringify([...fired].slice(-100)));
    };
    tick();
    const t = setInterval(tick, 30000);
    return () => clearInterval(t);
  }, [owner, enabled, lives, preferences]);

  if (!ask || !enabled || !lives?.length) return null;
  return (
    <div className="card fixed bottom-4 right-4 z-50 flex max-w-sm items-start gap-3 p-4 shadow-lg">
      <BellRing className="mt-0.5 h-5 w-5 shrink-0 text-primary" />
      <div className="flex-1 text-sm">
        <p className="font-semibold">Get class alerts on this device?</p>
        <p className="text-muted-foreground">
          Shortly before class, even if Tryumph is closed.
        </p>
        <button
          className="btn btn-primary mt-2"
          disabled={enabling}
          onClick={async () => {
            if (started.current) return;
            started.current = true;
            setEnabling(true);
            const r = await enablePush(owner).catch(() => "error" as const);
            started.current = false;
            if (!mounted.current) return;
            setEnabling(false);
            if (r === "error") {
              toast.error("Could not turn on class alerts. Please try again.");
              return;
            }
            saveFlag(askKey, "1");
            setAsk(false);
            if (r === "ok")
              toast.success("Class alerts are on for this device");
            else if (r === "new-tab")
              toast(
                "Open Tryumph in its own tab (or the live site) to turn on alerts.",
              );
            else if (r === "denied")
              toast(
                "Alerts are blocked — allow notifications in your browser's site settings.",
              );
            else
              toast(
                "This browser doesn't support alerts. On iPhone, add Tryumph to your Home Screen first.",
              );
          }}
        >
          Turn on alerts
        </button>
      </div>
      <button
        aria-label="Dismiss"
        onClick={() => {
          saveFlag(askKey, "1");
          setAsk(false);
        }}
      >
        <X className="h-4 w-4" />
      </button>
    </div>
  );
}
