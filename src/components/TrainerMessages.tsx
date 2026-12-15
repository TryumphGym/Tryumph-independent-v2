import { useEffect, useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { useChat, useUserId } from "@/lib/community";
import { writeMessageControl } from "@/lib/message-controls";
import { ReportContent } from "./ReportContent";
import { toast } from "sonner";

type Contact = {
  id: string;
  name: string;
  last: string;
  updated: string;
  incoming: boolean;
};
export function TrainerMessages({
  selectedTrainerId,
}: {
  selectedTrainerId?: string;
}) {
  const me = useUserId();
  if (!me) return <p className="card p-5">Sign in to message trainers.</p>;
  return (
    <TrainerInbox key={me} me={me} selectedTrainerId={selectedTrainerId} />
  );
}

function TrainerInbox({
  me,
  selectedTrainerId,
}: {
  me: string;
  selectedTrainerId: string | undefined;
}) {
  const [selected, setSelected] = useState<string | null>(
    selectedTrainerId ?? null,
  );
  const [drafts, setDrafts] = useState<Record<string, string>>({});
  const [busy, setBusy] = useState(false);
  const [controlBusy, setControlBusy] = useState(false);
  const queryClient = useQueryClient();
  const chat = useChat(me, selected);
  const { msgs, refresh: refreshChat } = chat;
  const controlsQuery = useQuery({
    queryKey: ["trainer-message-controls", me],
    gcTime: 0,
    retry: false,
    refetchInterval: 15000,
    queryFn: async ({ signal }) => {
      const result = await supabase
        .from("message_controls")
        .select("other_id,blocked,muted,read_at")
        .eq("user_id", me)
        .abortSignal(signal);
      if (result.error) throw result.error;
      return Object.fromEntries(result.data.map((row) => [row.other_id, row]));
    },
  });
  const contactsQuery = useQuery({
    queryKey: ["trainer-message-contacts", me],
    gcTime: 0,
    retry: false,
    refetchInterval: 15000,
    queryFn: async ({ signal }): Promise<Contact[]> => {
      const { data, error } = await supabase
        .from("messages")
        .select("sender_id,recipient_id,sender_name,text,created_at")
        .or(`sender_id.eq.${me},recipient_id.eq.${me}`)
        .order("created_at", { ascending: false })
        .limit(200)
        .abortSignal(signal);
      if (error) throw error;
      if (!data?.length) return [];
      const profiles = await supabase
        .rpc("message_contact_names")
        .abortSignal(signal);
      const names = new Map((profiles.data ?? []).map((p) => [p.id, p.name]));
      const contacts = new Map<string, Contact>();
      for (const row of data) {
        const incoming = row.recipient_id === me;
        const id = incoming ? row.sender_id : row.recipient_id;
        if (contacts.has(id)) continue;
        contacts.set(id, {
          id,
          name: names.get(id) || (incoming ? row.sender_name : "Member"),
          last: row.text,
          updated: row.created_at,
          incoming,
        });
      }
      return [...contacts.values()];
    },
  });
  const controls = controlsQuery.isError ? {} : (controlsQuery.data ?? {});
  const contacts = contactsQuery.isError ? [] : (contactsQuery.data ?? []);
  const refetchControls = controlsQuery.refetch;
  const controlsReady = controlsQuery.isSuccess;
  const readAt = selected ? controls[selected]?.read_at : null;
  const newestIncoming = selected
    ? msgs.reduce<string | null>(
        (latest, message) =>
          message.sender_id === selected &&
          message.recipient_id === me &&
          (!latest || message.created_at > latest)
            ? message.created_at
            : latest,
        null,
      )
    : null;
  useEffect(() => {
    if (
      !selected ||
      !controlsReady ||
      !newestIncoming ||
      (readAt && readAt >= newestIncoming)
    )
      return;
    let active = true;
    void writeMessageControl(me, selected, {
      field: "read_at",
      value: newestIncoming,
    })
      .then(() => {
        if (active) void refetchControls();
      })
      .catch(() => {
        if (active) toast.error("Unable to update read state");
      });
    return () => {
      active = false;
    };
  }, [me, selected, controlsReady, newestIncoming, readAt, refetchControls]);

  async function control(field: "blocked" | "muted") {
    if (!selected || !controlsReady || controlBusy) return;
    setControlBusy(true);
    try {
      await writeMessageControl(me, selected, {
        field,
        value: !controls[selected]?.[field],
      });
      await queryClient.invalidateQueries({
        queryKey: ["trainer-message-controls", me],
      });
    } catch {
      toast.error("Unable to save message control");
    } finally {
      setControlBusy(false);
    }
  }
  useEffect(() => {
    if (selectedTrainerId) setSelected(selectedTrainerId);
  }, [selectedTrainerId]);
  const draft = selected ? (drafts[selected] ?? "") : "";
  async function send() {
    if (
      !selected ||
      !draft.trim() ||
      busy ||
      !controlsReady ||
      controls[selected]?.blocked
    )
      return;
    const recipient = selected;
    const originalDraft = draft;
    setBusy(true);
    try {
      const { data: profile } = await supabase
        .from("profiles")
        .select("name")
        .eq("id", me)
        .maybeSingle();
      const { error } = await supabase.from("messages").insert({
        sender_id: me,
        recipient_id: recipient,
        sender_name: profile?.name ?? "Member",
        text: originalDraft.trim().slice(0, 2000),
      });
      if (error) throw error;
      setDrafts((current) =>
        current[recipient] === originalDraft
          ? { ...current, [recipient]: "" }
          : current,
      );
      void refreshChat();
      void contactsQuery.refetch();
    } catch {
      toast.error(
        "Could not send. Check account eligibility, blocks or the message limit and try again.",
      );
    } finally {
      setBusy(false);
    }
  }
  return (
    <section className="card space-y-3 p-5">
      <h2 className="text-xl font-bold">Messages</h2>
      {(contactsQuery.isError || controlsQuery.isError) && (
        <p role="alert">
          Some message information is unavailable.{" "}
          <button
            type="button"
            className="underline"
            onClick={() => {
              void contactsQuery.refetch();
              void refetchControls();
            }}
          >
            Retry
          </button>
        </p>
      )}
      <div className="grid min-w-0 gap-4 md:grid-cols-[minmax(0,220px)_minmax(0,1fr)]">
        <div className="min-w-0 space-y-1 border-b pb-3 md:border-b-0 md:border-r md:pb-0 md:pr-2">
          {contactsQuery.isPending && <p role="status">Loading conversations…</p>}
          {contactsQuery.isSuccess && !contacts.length && !selected && (
            <p className="text-sm text-muted-foreground">You have no trainer conversations yet.</p>
          )}
          {contacts.map((c) => (
            <button
              key={c.id}
              className={`block w-full rounded p-2 text-left text-sm ${selected === c.id ? "bg-secondary" : ""}`}
              type="button"
              aria-pressed={selected === c.id}
              onClick={() => setSelected(c.id)}
            >
              <strong className="break-words">
                {c.name}
                {c.incoming &&
                !controls[c.id]?.muted &&
                (!controls[c.id]?.read_at ||
                  c.updated > controls[c.id]!.read_at!)
                  ? " · Unread"
                  : ""}
              </strong>
              <p className="truncate text-xs text-muted-foreground">{c.last}</p>
            </button>
          ))}
          {selected && contactsQuery.isSuccess && !contacts.some((c) => c.id === selected) && (
            <p className="text-sm">New trainer inquiry</p>
          )}
        </div>
        <div className="min-w-0 space-y-3">
          {selected ? (
            <>
              <div className="flex flex-wrap gap-3 text-sm">
                <button
                  className="btn btn-outline"
                  disabled={!controlsReady || controlBusy}
                  onClick={() => void control("blocked")}
                >
                  {controls[selected]?.blocked ? "Unblock" : "Block"}
                </button>
                <button
                  className="btn btn-outline"
                  disabled={!controlsReady || controlBusy}
                  onClick={() => void control("muted")}
                >
                  {controls[selected]?.muted ? "Unmute" : "Mute unread alerts"}
                </button>
                <ReportContent
                  targetType="user"
                  targetId={selected}
                  label="Report account"
                />
              </div>
              <div role="region" aria-label="Trainer conversation" aria-busy={chat.isPending}
                className="max-h-80 space-y-2 overflow-y-auto" tabIndex={0}>
                {chat.isPending && <p role="status">Loading conversation…</p>}
                {chat.isError && (
                  <div role="alert">
                    <p>Could not load this conversation.</p>
                    <button type="button" className="btn btn-outline" disabled={chat.isFetching}
                      onClick={() => void refreshChat()}>Retry conversation</button>
                  </div>
                )}
                {msgs.map((m) => (
                  <p
                    key={m.id}
                    className={`break-words rounded-lg p-2 text-sm [overflow-wrap:anywhere] ${m.sender_id === me ? "bg-primary/10" : "bg-secondary"}`}
                  >
                    <strong>{m.sender_name}: </strong>
                    {m.text}
                    {m.sender_id !== me && (
                      <span className="ml-2">
                        <ReportContent
                          targetType="message"
                          targetId={m.id}
                          label="Report this message"
                        />
                      </span>
                    )}
                  </p>
                ))}
                {!chat.isPending && !chat.isError && !msgs.length && (
                  <p className="text-sm text-muted-foreground">
                    Ask about one-on-one availability, equipment, or training
                    style.
                  </p>
                )}
              </div>
              <textarea
                className="field"
                maxLength={2000}
                value={draft}
                aria-label="Message"
                onChange={(e) => {
                  const value = e.currentTarget.value;
                  setDrafts((current) => ({ ...current, [selected]: value }));
                }}
                placeholder="Write a message…"
              />
              <button
                className="btn btn-primary"
                disabled={
                  busy ||
                  !controlsReady ||
                  !draft.trim() ||
                  controls[selected]?.blocked
                }
                onClick={() => void send()}
              >
                {busy ? "Sending…" : "Send message"}
              </button>
            </>
          ) : (
            <p className="text-sm text-muted-foreground">
              Choose a conversation to reply.
            </p>
          )}
        </div>
      </div>
    </section>
  );
}
