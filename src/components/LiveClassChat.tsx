import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useEffect, useRef, useState } from "react";
import {
  getLiveClassChat,
  moderateLiveClassChat,
  reportLiveClassChat,
  sendLiveClassChat,
} from "@/lib/live-class-chat.functions";

type Reason =
  | "inappropriate_content"
  | "harassment"
  | "unsafe_fitness_advice"
  | "spam"
  | "other";

type ChatProps = {
  session: string;
  userId: string;
  participants?: { id: string; name: string }[];
};

export function LiveClassChat(props: ChatProps) {
  return <ChatForAccount key={`${props.userId}:${props.session}`} {...props} />;
}

function ChatForAccount({ session, userId, participants = [] }: ChatProps) {
  const [open, setOpen] = useState(false);
  const mounted=useRef(true);
  const lock=useRef(false);
  useEffect(()=>{mounted.current=true;return()=>{mounted.current=false;};},[]);
  const [text, setText] = useState("");
  const [notice, setNotice] = useState("");
  const [busy, setBusy] = useState(false);
  const [reporting, setReporting] = useState<string | null>(null);
  const [reason, setReason] = useState<Reason>("inappropriate_content");
  const [details, setDetails] = useState("");
  const pending = useRef<{ id: string; text: string } | null>(null);
  const client = useQueryClient();
  const key = ["live-classroom-chat", userId, session];
  const chat = useQuery({
    queryKey: key,
    enabled: open,
    retry: false,
    gcTime: 0,
    refetchInterval: 5000,
    queryFn: ({ signal }) => getLiveClassChat({ data: { session }, signal }),
  });

  async function change(
    action: () => Promise<unknown>,
    onSuccess?: () => void,
  ) {
    if (lock.current||!chat.isSuccess||!open) return;
    lock.current=true;
    setBusy(true);
    setNotice("");
    try {
      await action();
      if(!mounted.current)return;
      onSuccess?.();
      await client.cancelQueries({ queryKey: key });
      await client.invalidateQueries({ queryKey: key });
    } catch {
      if(mounted.current)setNotice("Could not update classroom chat. Try again.");
    } finally {
      lock.current=false;
      if(mounted.current)setBusy(false);
    }
  }

  function send() {
    const message = text.trim();
    if (lock.current || !message || !chat.isSuccess || chat.data.paused || !chat.data.canSend)
      return;
    const entry =
      pending.current?.text === message
        ? pending.current
        : { id: crypto.randomUUID(), text: message };
    pending.current = entry;
    void change(
      () => sendLiveClassChat({ data: { session, ...entry } }),
      () => {
        pending.current = null;
        setText("");
      },
    );
  }

  return (
    <details
      className="card space-y-3 p-4"
      onToggle={(event) => {
        const next = event.currentTarget.open;
        setOpen(next);
        if (!next) {
          setReporting(null);
          setDetails("");
          setText("");
          setNotice("");
          // Keep the retry identity after a lost response or a close/reopen.
          client.removeQueries({ queryKey: key });
        }
      }}
    >
      <summary className="cursor-pointer font-semibold">
        Class text chat
      </summary>
      {open && (
        <>
          <p className="text-xs text-muted-foreground">
            Share class questions with the people in this room. Keep personal
            information private. Reports go to Tryumph’s safety team.
          </p>
          {chat.isPending && <p role="status">Checking classroom access…</p>}
          {chat.isError && (
            <p role="alert">
              Classroom access could not be confirmed. <button type="button" className="underline" disabled={chat.isFetching||busy} onClick={()=>void chat.refetch()}>Retry chat</button>
            </p>
          )}
          {chat.isSuccess && (
            <>
              {chat.data.isHost && (
                <button
                  className="btn btn-outline"
                  type="button"
                  disabled={busy}
                  onClick={() =>
                    void change(() =>
                      moderateLiveClassChat({
                        data: {
                          session,
                          action: "pause",
                          value: !chat.data.paused,
                        },
                      }),
                    )
                  }
                >
                  {chat.data.paused ? "Resume text chat" : "Pause text chat"}
                </button>
              )}
              {chat.data.isHost && participants.length > 0 && (
                <details>
                  <summary className="cursor-pointer">Manage participant text chat</summary>
                  <ul className="mt-2 space-y-2">
                    {participants.map(({ id, name }) => {
                      const muted = chat.data.mutedParticipants?.includes(id) ?? false;
                      return (
                        <li key={id} className="flex flex-wrap items-center gap-2">
                          <span>{name}</span>
                          <button
                            type="button"
                            className="btn btn-outline"
                            aria-label={`${muted ? "Unmute" : "Mute"} text chat for ${name}`}
                            disabled={busy}
                            onClick={() => void change(() => moderateLiveClassChat({
                              data: { session, action: "mute", participant: id, value: !muted },
                            }))}
                          >
                            {muted ? "Unmute text chat" : "Mute text chat"}
                          </button>
                        </li>
                      );
                    })}
                  </ul>
                </details>
              )}
              <ul
                className="max-h-52 space-y-2 overflow-auto"
                aria-label="Class messages"
                role="log"
                aria-live="polite"
              >
                {!chat.data.messages.length&&<li className="text-sm text-muted-foreground">No class messages yet.</li>}
                {chat.data.messages.map((message) => (
                  <li
                    key={message.id}
                    className="break-words rounded border border-border p-2 text-sm"
                  >
                    <p className="font-semibold">
                      {message.name}
                      {message.mine && " (you)"}
                    </p>
                    <p>{message.text}</p>
                    <div className="flex flex-wrap gap-2">
                      {chat.data.isHost && (
                        <button
                          type="button"
                          disabled={busy}
                          className="text-xs underline"
                          onClick={() =>
                            void change(() =>
                              moderateLiveClassChat({
                                data: {
                                  session,
                                  action: "hide",
                                  message: message.id,
                                },
                              }),
                            )
                          }
                        >
                          Hide message
                        </button>
                      )}
                      {!message.mine && (
                        <button
                          type="button"
                          disabled={busy}
                          className="text-xs underline"
                          onClick={() => {
                            setReporting(message.id);
                            setReason("inappropriate_content");
                            setDetails("");
                          }}
                        >
                          Report message
                        </button>
                      )}
                    </div>
                    {reporting === message.id && (
                      <form
                        className="mt-2 space-y-2"
                        onSubmit={(event) => {
                          event.preventDefault();
                          void change(
                            () =>
                              reportLiveClassChat({
                                data: {
                                  session,
                                  message: message.id,
                                  reason,
                                  details,
                                },
                              }),
                            () => {
                              setReporting(null);
                              setDetails("");
                              setNotice("Report sent to the safety team.");
                            },
                          );
                        }}
                      >
                        <label className="block">
                          Reason
                          <select
                            className="field block"
                            disabled={busy}
                            value={reason}
                            onChange={(event) =>
                              setReason(event.target.value as Reason)
                            }
                          >
                            <option value="inappropriate_content">
                              Inappropriate content
                            </option>
                            <option value="harassment">
                              Harassment or bullying
                            </option>
                            <option value="unsafe_fitness_advice">
                              Unsafe fitness advice
                            </option>
                            <option value="spam">Spam</option>
                            <option value="other">Other concern</option>
                          </select>
                        </label>
                        <label className="block">
                          Optional details
                          <input
                            className="field block"
                            maxLength={1000}
                            disabled={busy}
                            value={details}
                            onChange={(event) => setDetails(event.target.value)}
                          />
                        </label>
                        <button className="btn btn-outline" disabled={busy}>
                          Submit report
                        </button>
                        <button
                          className="btn btn-ghost"
                          type="button"
                          disabled={busy}
                          onClick={() => setReporting(null)}
                        >
                          Cancel
                        </button>
                      </form>
                    )}
                  </li>
                ))}
              </ul>
              {chat.data.paused ? (
                <p role="status">The trainer paused text chat.</p>
              ) : chat.data.canSend ? (
                <form
                  className="space-y-2"
                  onSubmit={(event) => {
                    event.preventDefault();
                    send();
                  }}
                >
                  <label className="block">
                    Class message
                    <input
                      className="field block"
                      type="text"
                      value={text}
                      maxLength={300}
                      onChange={(event) => setText(event.target.value)}
                      disabled={busy}
                    />
                  </label>
                  <button
                    className="btn btn-primary"
                    disabled={busy || !text.trim()}
                  >
                    Send message
                  </button>
                </form>
              ) : (
                <p role="status">
                  {chat.data.muted ? "The trainer muted your text chat for this class." : "Posting is restricted for your account."}
                </p>
              )}
            </>
          )}
          {notice && <p role="status">{notice}</p>}
        </>
      )}
    </details>
  );
}
