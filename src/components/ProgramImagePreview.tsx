import { useEffect, useRef, useState } from "react";
import { previewProgramImage } from "@/lib/programs.functions";
import { useUserId } from "@/lib/community";

export function ProgramImagePreview({ id }: { id: string }) {
  const owner = useUserId();
  return owner ? <Preview key={`${owner}:${id}`} owner={owner} id={id} /> : null;
}

function Preview({ id, owner }: { id: string; owner: string }) {
  const [url, setUrl] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState(false);
  const request = useRef<AbortController | null>(null);
  useEffect(() => () => request.current?.abort(), []);

  async function open() {
    if (request.current) return;
    const controller = new AbortController();
    request.current = controller;
    setBusy(true);
    setError(false);
    try {
      const result = await previewProgramImage({ data: { id, owner }, signal: controller.signal });
      if (!controller.signal.aborted) setUrl(result);
    } catch {
      if (!controller.signal.aborted) setError(true);
    } finally {
      request.current = null;
      if (!controller.signal.aborted) setBusy(false);
    }
  }

  return (
    <div>
      {!url && <button type="button" className="btn btn-ghost" disabled={busy}
        onClick={() => void open()}>
        {busy ? "Opening image…" : "Private image preview"}
      </button>}
      {error && <p role="alert">Image preview unavailable. Try again.</p>}
      {url && (
        <div className="mt-2">
          <img src={url} alt="Private trainer demonstration"
            referrerPolicy="no-referrer" className="max-h-80 max-w-full rounded object-contain"
            onError={() => { setUrl(null); setError(true); }} />
          <button type="button" className="btn btn-ghost" onClick={() => setUrl(null)}>
            Close image preview
          </button>
        </div>
      )}
    </div>
  );
}
