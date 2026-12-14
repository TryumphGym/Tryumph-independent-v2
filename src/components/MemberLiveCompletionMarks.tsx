import { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { z } from "zod";
import { supabase } from "@/integrations/supabase/client";

const pageSize = 20;
const dateTime = z.iso.datetime({ offset: true });
const choicesSchema = z.array(z.object({
  session_id: z.uuid(),
  title: z.string(),
  starts_at: dateTime,
  completed_at: dateTime.nullable(),
})).max(pageSize + 1);

export function MemberLiveCompletionMarks({ owner }: { owner: string }) {
  return <CompletionMarks key={owner} owner={owner} />;
}

function CompletionMarks({ owner }: { owner: string }) {
  const [open, setOpen] = useState(false);
  const [cursors, setCursors] = useState<{ id: string; date: string }[]>([]);
  const cursor = cursors.at(-1);
  const queryClient = useQueryClient();
  const scope = ["private-live-completion", owner] as const;
  const queryKey = [...scope, cursor] as const;
  const choices = useQuery({
    queryKey,
    enabled: open,
    gcTime: 0,
    retry: false,
    queryFn: async ({ signal }) => {
      const { data, error } = await supabase.rpc("my_live_completion_choices", {
        p_owner: owner,
        ...(cursor ? { p_before: cursor.date, p_before_id: cursor.id } : {}),
      }).abortSignal(signal);
      if (error) throw error;
      const rows = choicesSchema.parse(data);
      if (new Set(rows.map((row) => row.session_id)).size !== rows.length)
        throw new Error("Invalid completion history");
      return rows;
    },
  });
  const mark = useMutation({
    mutationFn: async ({ id, complete }: { id: string; complete: boolean }) => {
      const { data, error } = await supabase.rpc("set_my_live_completion", {
        p_owner: owner, p_session: id, p_complete: complete,
      });
      if (error) throw error;
      return complete ? dateTime.parse(data) : z.null().parse(data);
    },
    onSuccess: (completed_at, { id }) => {
      queryClient.setQueryData(queryKey, (rows: z.infer<typeof choicesSchema> | undefined) =>
        rows?.map((row) => row.session_id === id ? { ...row, completed_at } : row));
      void queryClient.invalidateQueries({ queryKey: scope });
    },
  });
  const rows = choices.isSuccess ? choices.data.slice(0, pageSize) : [];
  const last = rows.at(-1);
  const more = choices.isSuccess && choices.data.length > pageSize;

  return (
    <details className="rounded border p-3" onToggle={(event) => setOpen(event.currentTarget.open)}>
      <summary className="cursor-pointer font-semibold">Live class completion marks</summary>
      {open && <div className="mt-3 space-y-3">
        <p className="text-sm text-muted-foreground">
          After an attended class closes, you can record that you completed it. Your mark stays private. It does not change charges, verified attendance, or your manual workout log.
        </p>
        {choices.isPending && <p role="status">Loading attended classes…</p>}
        {choices.isError && <p role="alert">
          Could not load attended classes. <button type="button" className="underline" onClick={() => void choices.refetch()}>Retry classes</button>
        </p>}
        {choices.isSuccess && !rows.length && <p>No closed classes with recorded attendance on this page.</p>}
        {rows.length > 0 && <ul className="space-y-2">
          {rows.map((row) => (
            <li key={row.session_id} className="flex flex-wrap items-center gap-2 rounded border p-3">
              <div className="min-w-0 flex-1 break-words">
                <p className="font-medium">{row.title}</p>
                <p className="text-sm text-muted-foreground">
                  <time dateTime={row.starts_at}>{row.starts_at.slice(0, 10)} UTC</time>
                  {row.completed_at && " · Marked complete"}
                </p>
              </div>
              <button type="button" className="btn btn-outline" disabled={mark.isPending || choices.isFetching}
                aria-label={`${row.completed_at ? "Remove completion mark for" : "Mark complete"} ${row.title}`}
                onClick={() => mark.mutate({ id: row.session_id, complete: !row.completed_at })}>
                {row.completed_at ? "Remove mark" : "Mark complete"}
              </button>
            </li>
          ))}
        </ul>}
        {mark.isError && <p role="alert">Could not save your completion mark. Try again.</p>}
        {mark.isSuccess && <p role="status">{mark.variables?.complete ? "Completion marked." : "Completion mark removed."}</p>}
        {(cursor || more) && <nav className="flex flex-wrap gap-2" aria-label="Live completion pages">
          <button type="button" className="btn btn-outline" disabled={!cursor || choices.isFetching || mark.isPending}
            onClick={() => { mark.reset(); setCursors((old) => old.slice(0, -1)); }}>Newer classes</button>
          <button type="button" className="btn btn-outline" disabled={!more || !last || choices.isFetching || mark.isPending}
            onClick={() => { if (last) { mark.reset(); setCursors((old) => [...old, { id: last.session_id, date: last.starts_at }]); } }}>Older classes</button>
        </nav>}
      </div>}
    </details>
  );
}
