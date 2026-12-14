import { useEffect, useRef, useState } from "react";
import { getPrivateVideoUrl } from "@/lib/videos.functions";
import { useUserId } from "@/lib/community";

export function PrivateVideoPreview({ id }: { id: string }) {
  const owner = useUserId();
  return owner ? <Preview key={`${owner}:${id}`} id={id} owner={owner} /> : null;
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
      const result = await getPrivateVideoUrl({ data: { id, owner }, signal: controller.signal });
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
      {!url && <button type="button" className="btn btn-outline" disabled={busy}
        onClick={() => void open()}>
        {busy ? "Opening preview…" : "Private preview"}
      </button>}
      {error && <p role="alert">Private preview unavailable. Try again.</p>}
      {url && (
        <div className="mt-2">
          {url.startsWith("https://iframe.mediadelivery.net/") ? (
            <iframe src={url} title="Private workout review" allowFullScreen
              allow="autoplay; encrypted-media; picture-in-picture"
              referrerPolicy="no-referrer" className="aspect-video w-full" />
          ) : (
            <video src={url} controls className="aspect-video w-full" />
          )}
          <button type="button" className="btn btn-ghost" onClick={() => setUrl(null)}>
            Close preview
          </button>
        </div>
      )}
    </div>
  );
}
