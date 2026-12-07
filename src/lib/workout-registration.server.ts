import { supabaseAdmin } from "@/integrations/supabase/client.server";

export const registrationRequiredMessage =
  "Free account registration required to play this workout.";

export async function requireRegisteredWorkoutViewer(
  authorization: string | null,
) {
  const token = /^Bearer ([^\s]+)$/i.exec(authorization ?? "")?.[1];
  if (!token) throw new Error(registrationRequiredMessage);
  const { data, error } = await supabaseAdmin.auth.getUser(token);
  if (error || !data.user || data.user.is_anonymous === true)
    throw new Error(registrationRequiredMessage);
  const [profile, allowed] = await Promise.all([
    supabaseAdmin
      .from("profiles")
      .select("id")
      .eq("id", data.user.id)
      .maybeSingle(),
    supabaseAdmin.rpc("account_can_act", {
      p_id: data.user.id,
      p_content: false,
    }),
  ]);
  if (profile.error || !profile.data || allowed.error || allowed.data !== true)
    throw new Error(registrationRequiredMessage);
  return data.user.id;
}

/** Keep member-facing issuance paths aligned with the approved workout catalog. */
export async function assertWorkoutPlaybackAllowed(
  workout: { category: string; registration_required: boolean },
  expectedUserId?: string,
) {
  if (/youth|homeschool|nutrition/i.test(workout.category))
    throw new Error("Approved workout not available");
  if (!workout.registration_required) return;
  const { getRequest } = await import("@tanstack/react-start/server");
  const viewer = await requireRegisteredWorkoutViewer(
    getRequest()?.headers.get("authorization") ?? null,
  );
  if (expectedUserId !== undefined && viewer !== expectedUserId)
    throw new Error(registrationRequiredMessage);
}
