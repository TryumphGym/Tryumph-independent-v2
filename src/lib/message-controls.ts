import { supabase } from "@/integrations/supabase/client";

export type MessageControlChange =
  | { field: "blocked"; value: boolean }
  | { field: "muted"; value: boolean }
  | { field: "read_at"; value: string };

export async function writeMessageControl(
  userId: string,
  otherId: string,
  change: MessageControlChange,
) {
  const value =
    change.field === "read_at"
      ? { read_at: change.value }
      : change.field === "blocked"
        ? { blocked: change.value }
        : { muted: change.value };
  const update = async () => {
    let query = supabase
      .from("message_controls")
      .update(value)
      .eq("user_id", userId)
      .eq("other_id", otherId);
    if (change.field === "read_at") {
      query = query.or(`read_at.is.null,read_at.lt.${change.value}`);
    }
    const result = await query.select("other_id");
    if (result.error) throw result.error;
    return result.data.length > 0;
  };

  if (await update()) return;
  const inserted = await supabase.from("message_controls").insert({
    user_id: userId,
    other_id: otherId,
    ...value,
  });
  if (!inserted.error) return;
  if (inserted.error.code !== "23505") throw inserted.error;
  // Another control or tab created the row. Retry the same field only.
  // An already-current read cursor correctly updates zero rows.
  await update();
}
