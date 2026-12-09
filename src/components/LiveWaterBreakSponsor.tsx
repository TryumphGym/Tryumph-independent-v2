import { useServerFn } from "@tanstack/react-start";
import { useEffect, useRef, useState } from "react";
import {
  getLiveBreakSponsor,
  recordLiveBreakSponsor,
} from "@/lib/live-water-break-sponsorship.functions";

export function LiveWaterBreakSponsor({
  sessionId,
  breakId,
  remainingSeconds,
}: {
  sessionId: string;
  breakId: string;
  remainingSeconds: number;
}) {
  const issue = useServerFn(getLiveBreakSponsor);
  const record = useServerFn(recordLiveBreakSponsor);
  const [creative, setCreative] =
    useState<Awaited<ReturnType<typeof getLiveBreakSponsor>>>(null);
  const [ready, setReady] = useState(false);
  const [visible, setVisible] = useState(false);
  const area = useRef<HTMLElement>(null);
  const watched = useRef<Promise<boolean> | null>(null);

  useEffect(() => {
    const request = new AbortController();
    let expires: ReturnType<typeof setTimeout> | undefined;
    const startedAt = Date.now();
    void issue({ data: { sessionId, breakId }, signal: request.signal })
      .then((result) => {
        if (request.signal.aborted || !result) return;
        const remaining =
          Date.parse(result.expiresAt) - Date.now() - (Date.now() - startedAt);
        if (remaining <= 0) return;
        setCreative(result);
        expires = setTimeout(() => setCreative(null), remaining);
      })
      .catch(() => undefined);
    return () => {
      request.abort();
      clearTimeout(expires);
    };
  }, [breakId, issue, sessionId]);

  useEffect(() => {
    if (
      !creative ||
      !area.current ||
      typeof IntersectionObserver === "undefined"
    )
      return;
    let inView = false;
    const update = () =>
      setVisible(inView && document.visibilityState === "visible");
    const observer = new IntersectionObserver(
      ([entry]) => {
        inView = (entry?.intersectionRatio ?? 0) >= 0.5;
        update();
      },
      { threshold: 0.5 },
    );
    observer.observe(area.current);
    document.addEventListener("visibilitychange", update);
    return () => {
      observer.disconnect();
      document.removeEventListener("visibilitychange", update);
    };
  }, [creative]);

  useEffect(() => {
    if (!creative || !ready || !visible) return;
    const request = new AbortController();
    const impression = setTimeout(() => {
      watched.current = record({
        data: { sessionId, breakId, slotId: creative.id, event: "impression" },
        signal: request.signal,
      }).catch(() => false);
    }, 2_100);
    const completion =
      creative.kind === "image"
        ? setTimeout(() => {
            void watched.current
              ?.then((eligible) => {
                if (eligible && !request.signal.aborted) {
                  return record({
                    data: {
                      sessionId,
                      breakId,
                      slotId: creative.id,
                      event: "complete",
                    },
                    signal: request.signal,
                  });
                }
                return false;
              })
              .catch(() => undefined);
          }, creative.durationSeconds * 1_000)
        : undefined;
    return () => {
      request.abort();
      clearTimeout(impression);
      clearTimeout(completion);
    };
  }, [breakId, creative, ready, record, sessionId, visible]);

  if (!creative || remainingSeconds <= 0) return null;
  return (
    <aside
      ref={area}
      aria-label="Sponsored content"
      className="max-w-sm rounded-lg border p-3"
    >
      <p className="text-xs font-semibold">Sponsored content</p>
      {creative.kind === "video" ? (
        <video
          src={creative.url}
          aria-label={creative.title}
          className="mt-2 max-h-32 w-full object-contain"
          muted
          playsInline
          autoPlay
          onLoadedMetadata={(event) => {
            if (
              !Number.isFinite(event.currentTarget.duration) ||
              event.currentTarget.duration > creative.durationSeconds + 0.25
            )
              setCreative(null);
          }}
          onPlaying={() => setReady(true)}
          onWaiting={() => setReady(false)}
          onError={() => setCreative(null)}
          onEnded={() => {
            if (!visible || document.visibilityState !== "visible") return;
            void watched.current
              ?.then((eligible) => {
                if (!eligible || !area.current) return;
                return record({
                  data: {
                    sessionId,
                    breakId,
                    slotId: creative.id,
                    event: "complete",
                  },
                });
              })
              .catch(() => undefined);
          }}
        />
      ) : (
        <img
          src={creative.url}
          alt={creative.title}
          referrerPolicy="no-referrer"
          className="mt-2 max-h-32 w-full object-contain"
          onLoad={() => setReady(true)}
          onError={() => setCreative(null)}
        />
      )}
    </aside>
  );
}
