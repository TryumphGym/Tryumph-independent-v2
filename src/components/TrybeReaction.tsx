import { Heart } from "lucide-react";
import { useRef } from "react";

export function TrybeReaction({
  liked,
  count,
  toggle,
}: {
  liked: boolean;
  count: number;
  toggle: () => Promise<void>;
}) {
  const pending = useRef(false);

  const update = async () => {
    if (pending.current) return;
    pending.current = true;
    try {
      await toggle();
    } finally {
      pending.current = false;
    }
  };

  const label = `${count} ${count === 1 ? "like" : "likes"}`;
  return (
    <button
      type="button"
      aria-label={`Like this post, ${label}`}
      aria-pressed={liked}
      className={`flex items-center gap-1 ${liked ? "text-primary" : ""}`}
      onClick={() => void update()}
    >
      <Heart
        aria-hidden="true"
        className={`h-4 w-4 ${liked ? "fill-primary" : ""}`}
      />
      {label}
    </button>
  );
}
