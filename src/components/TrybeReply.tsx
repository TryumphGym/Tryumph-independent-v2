import { useRef, useState } from "react";

export function TrybeReply({
  send,
}: {
  send: (text: string) => Promise<boolean>;
}) {
  const [draft, setDraft] = useState("");
  const [sending, setSending] = useState(false);
  const pending = useRef(false);

  async function submit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const text = draft.trim();
    if (!text || pending.current) return;
    pending.current = true;
    setSending(true);
    try {
      if (await send(text)) {
        setDraft((current) => (current.trim() === text ? "" : current));
      }
    } finally {
      pending.current = false;
      setSending(false);
    }
  }

  return (
    <form className="mt-3 flex gap-2" onSubmit={submit}>
      <input
        className="field min-w-0"
        aria-label="Reply to this post"
        placeholder="Say something encouraging…"
        value={draft}
        onChange={(event) => setDraft(event.target.value)}
      />
      <button type="submit" className="btn btn-ghost" disabled={sending}>
        {sending ? "Sending…" : "Reply"}
      </button>
    </form>
  );
}
