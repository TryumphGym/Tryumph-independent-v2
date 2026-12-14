import { supabase } from "@/integrations/supabase/client";
import { registeredUserId } from "./registered-identity";
/** Presentation routing never writes the persisted role or derives privileges from local state. */
export async function authenticatedExperience() {
  const auth = await supabase.auth.getUser();
  const userId = registeredUserId(auth.data.user);
  if (auth.error || !userId)
    throw new Error("Sign in to verify your account.");
  const profile = await supabase
    .from("profiles")
    .select("role")
    .eq("id", userId)
    .single();
  if (profile.error || (profile.data?.role !== "member" && profile.data?.role !== "trainer"))
    throw new Error(
      "Signed in, but could not verify your account role. Please retry.",
    );
  return {
    userId,
    landing:
      profile.data.role === "trainer" ? ("/studio" as const) : ("/" as const),
  };
}
