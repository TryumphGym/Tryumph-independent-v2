import { ClientOnly } from "@tanstack/react-router";
import { Video } from "lucide-react";
import { lazy, Suspense, useEffect, useState } from "react";
import { Dialog, DialogContent, DialogDescription, DialogTitle, DialogTrigger } from "@/components/ui/dialog";

const LiveRoom = lazy(() => import("@/components/LiveRoom"));

// Join opens 10 minutes before the session and stays open 60 minutes after start.
export const OPEN_BEFORE_MIN = 10;
export const OPEN_AFTER_MIN = 60;

export function sessionWindow(date: string, time: string, now: Date) {
  if (time === "ALL") return "closed" as const;
  const start = new Date(`${date}T${time}:00`).getTime();
  // Trainer calendar is displayed in Central time; do not parse it in each viewer’s local zone.
  const central = now
    .toLocaleString("sv-SE", { timeZone: "America/Chicago", hour12: false })
    .replace(" ", "T");
  const t = new Date(central).getTime();
  if (!Number.isFinite(start) || !Number.isFinite(t)) return "closed" as const;
  if (t < start - OPEN_BEFORE_MIN * 60000) return "early" as const;
  if (t > start + OPEN_AFTER_MIN * 60000) return "ended" as const;
  return "open" as const;
}

export const sessionRoomId = (trainerId: string, date: string, time: string) =>
  `oneonone-${trainerId}-${date}-${time}`;

export function SessionJoinButton({
  trainerId,
  date,
  time,
  title,
  hostName,
  isTrainer = false,
  accessEndsAt,
}: {
  trainerId: string;
  date: string;
  time: string;
  title: string;
  hostName: string;
  isTrainer?: boolean;
  accessEndsAt?: string | undefined;
}) {
  const [now, setNow] = useState<Date | null>(null);
  const [inRoom, setInRoom] = useState(false);
  useEffect(() => {
    setNow(new Date());
    const i = setInterval(() => setNow(new Date()), 30000);
    return () => clearInterval(i);
  }, []);
  if (!now) return null;
  const baseWindow = sessionWindow(date, time, now);
  const w =
    accessEndsAt && baseWindow !== "early"
      ? now.getTime() <= Date.parse(accessEndsAt)
        ? "open"
        : "ended"
      : baseWindow;
  if (w === "open" || inRoom) {
    const loading = <p role="status" className="text-muted-foreground">Loading the room…</p>;
    return (
      <Dialog open={inRoom} onOpenChange={setInRoom}>
        <DialogTrigger asChild>
          <button type="button" className="btn btn-primary">
            <Video className="h-4 w-4" aria-hidden="true" />
            Join video session
          </button>
        </DialogTrigger>
        <DialogContent className="max-h-[calc(100dvh-1rem)] w-[calc(100%_-_1rem)] max-w-5xl overflow-y-auto pt-10"
          onPointerDownOutside={(event) => event.preventDefault()}>
          <DialogTitle>{title}</DialogTitle>
          <DialogDescription className="sr-only">Private session with {hostName}.</DialogDescription>
          <ClientOnly fallback={loading}>
            <Suspense fallback={loading}>
              <LiveRoom roomId={sessionRoomId(trainerId, date, time)} title={title}
                hostName={hostName} isHost={isTrainer} onLeave={() => setInRoom(false)} />
            </Suspense>
          </ClientOnly>
        </DialogContent>
      </Dialog>
    );
  }
  return (
    <span className="text-xs text-muted-foreground">
      {w === "early"
        ? `Join button opens ${OPEN_BEFORE_MIN} min before`
        : w === "ended"
          ? "Session ended"
          : ""}
    </span>
  );
}
