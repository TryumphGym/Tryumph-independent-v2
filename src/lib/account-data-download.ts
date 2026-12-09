import { supabase } from "@/integrations/supabase/client";

export async function downloadOwnJson(
  owner: string,
  signal: AbortSignal,
  filename: string,
  payload: unknown,
) {
  const { data, error } = await supabase.auth.getUser();
  signal.throwIfAborted();
  if (error || data.user?.id !== owner) throw new Error("Account changed");
  const url = URL.createObjectURL(
    new Blob([JSON.stringify(payload, null, 2)], { type: "application/json" }),
  );
  const link = document.createElement("a");
  link.href = url;
  link.download = filename;
  document.body.append(link);
  try {
    link.click();
  } finally {
    link.remove();
    window.setTimeout(() => URL.revokeObjectURL(url), 1000);
  }
}
