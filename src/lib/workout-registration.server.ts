import { supabaseAdmin } from "@/integrations/supabase/client.server";

export const registrationRequiredMessage = "Free account registration required to play this workout.";

export async function requireRegisteredWorkoutViewer(authorization: string | null) {
  const token = /^Bearer ([^\s]+)$/i.exec(authorization ?? "")?.[1];
  if (!token) throw new Error(registrationRequiredMessage);
  const { data, error } = await supabaseAdmin.auth.getUser(token);
  if (error || !data.user || data.user.is_anonymous === true)
    throw new Error(registrationRequiredMessage);
  const [profile, allowed] = await Promise.all([
    supabaseAdmin.from("profiles").select("id").eq("id", data.user.id).maybeSingle(),
    supabaseAdmin.rpc("account_can_act", {p_id:data.user.id,p_content:false}),
  ]);
  if (profile.error || !profile.data || allowed.error || allowed.data !== true)
    throw new Error(registrationRequiredMessage);
  return data.user.id;
}
