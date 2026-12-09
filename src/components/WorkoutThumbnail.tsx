import { useEffect, useRef, useState } from "react";
import { thumbFor, workoutThumbFor } from "@/lib/thumbs";
import { getWorkoutThumbnail } from "@/lib/workout-thumbnail.functions";

export function WorkoutThumbnail({
  id,
  path,
  category,
  className,
}: {
  id: string;
  path: string;
  category: string;
  className?: string;
}) {
  const element = useRef<HTMLImageElement>(null);
  const [custom, setCustom] = useState<string>();
  const [defaultFailed, setDefaultFailed] = useState(false);
  useEffect(() => {
    if (!element.current || typeof IntersectionObserver === "undefined") return;
    const request = new AbortController();
    const observer = new IntersectionObserver(([entry]) => {
      if (!entry?.isIntersecting) return;
      observer.disconnect();
      void getWorkoutThumbnail({ data: { id }, signal: request.signal })
        .then((url) => {
          if (!request.signal.aborted && url) setCustom(url);
        })
        .catch(() => undefined);
    });
    observer.observe(element.current);
    return () => {
      observer.disconnect();
      request.abort();
    };
  }, [id]);

  return (
    <img
      ref={element}
      src={
        custom ??
        (defaultFailed ? thumbFor(category) : workoutThumbFor(path, category))
      }
      alt=""
      loading="lazy"
      referrerPolicy="no-referrer"
      width={1088}
      height={608}
      className={className}
      onError={() => {
        if (custom) setCustom(undefined);
        else setDefaultFailed(true);
      }}
    />
  );
}
