import { isNotificationQuiet } from "./notification-quiet-hours";
import { runtimeEnv } from "./runtime-env.server";
import type { Database } from "@/integrations/supabase/types";

type Notice = Database["public"]["Functions"]["prepare_account_notification_email"]["Returns"][number];
type Outcome = "delivered" | "cancelled" | "retry" | "quiet";
const summaries = {
  trainer_update: "An update from a trainer you follow is available.",
  class_reminder: "A live class you reserved starts soon.",
  booking: "A booking update is available.",
  credential: "A trainer credential update is available.",
  trybe_update: "A Trybe update is available.",
  progress: "Your weekly activity summary is available.",
  motivation: "Your weekly encouragement is available.",
  partner_checkin: "Your accountability check-in reminder is available.",
  creator_update: "A Trainer Studio update is available.",
} as const;

function emailConfiguration() {
  if (runtimeEnv("ACCOUNT_NOTICE_EMAIL_ENABLED") !== "true") return null;
  const key = runtimeEnv("RESEND_API_KEY");
  const from = runtimeEnv("ACCOUNT_NOTICE_EMAIL_FROM");
  const origin = runtimeEnv("APP_ORIGIN");
  if (!key || !from || !/^[a-z0-9.!#$%&'*+/=?^_`{|}~-]+@(tryumphgym\.com|qa-mail\.tryumphgym\.com)$/i.test(from) || !origin)
    throw new Error("Account email configuration unavailable");
  const application = new URL(origin);
  if (application.protocol !== "https:" || application.username || application.password)
    throw new Error("Account email requires a secure application origin");
  return { key, from, origin: application.origin };
}

type EmailConfiguration = NonNullable<ReturnType<typeof emailConfiguration>>;

export async function sendAccountNotificationEmail(
  id: string,
  notice: Notice,
  configuration: EmailConfiguration,
  send = fetch,
  now = new Date(),
): Promise<Outcome> {
  if (isNotificationQuiet(notice, now)) return "quiet";
  if (!Object.hasOwn(summaries, notice.kind)) return "cancelled";
  const message = summaries[notice.kind as keyof typeof summaries];
  const location = notice.kind === "credential" || notice.kind === "creator_update" ? "/studio" : "/account";
  try {
    const response = await send("https://api.resend.com/emails", {
      method: "POST",
      redirect: "error",
      signal: AbortSignal.timeout(10_000),
      headers: {
        Authorization: `Bearer ${configuration.key}`,
        "Content-Type": "application/json",
        "Idempotency-Key": `account-notice:${id}`,
      },
      body: JSON.stringify({
        from: `Tryumph Gym <${configuration.from}>`,
        to: [notice.recipient],
        subject: "You have an update on Tryumph Gym",
        text: `${message}\n\nSign in to read the update or change your notification preferences: ${configuration.origin}${location}`,
      }),
    });
    if (!response.ok) {
      return [401, 403, 408, 429].includes(response.status) || response.status >= 500 ? "retry" : "cancelled";
    }
    const result = await response.json() as { id?: unknown };
    return typeof result.id === "string" && result.id.length > 0 ? "delivered" : "retry";
  } catch {
    return "retry";
  }
}

export async function dispatchAccountNotificationEmail() {
  const configuration = emailConfiguration();
  if (!configuration) return;
  const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
  const pending = await supabaseAdmin.rpc("claim_account_notification_email");
  if (pending.error) throw new Error("Account email queue unavailable");

  let failed = false;
  for (const { notice_id, lease_token } of pending.data) {
    try {
      const args = { p_notice: notice_id, p_lease: lease_token };
      const prepared = await supabaseAdmin.rpc("prepare_account_notification_email", args);
      if (prepared.error) throw new Error("Account email eligibility unavailable");
      const notice = prepared.data[0];
      const outcome = notice
        ? await sendAccountNotificationEmail(notice_id, notice, configuration)
        : "cancelled";
      const saved = await supabaseAdmin.rpc("finish_account_notification_email", { ...args, p_outcome: outcome });
      if (saved.error) throw new Error("Account email state unavailable");
    } catch {
      failed = true;
    }
  }
  if (failed) throw new Error("Some account email jobs will retry");
}
