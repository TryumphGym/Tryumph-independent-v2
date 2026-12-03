import { createFileRoute } from "@tanstack/react-router";
import { lazy, Suspense, useState } from "react";
import { QA_LIVEKIT_ROOM } from "@/lib/qa-livekit-room";

const LiveRoom = lazy(() => import("@/components/LiveRoom"));

export const Route = createFileRoute("/qa-attendance")({
  component: QaAttendance,
});

function QaAttendance() {
  const [joined, setJoined] = useState(false);
  return (
    <main className="mx-auto max-w-3xl space-y-4 p-6">
      <h1 className="text-2xl font-bold">QA attendance test</h1>
      {joined ? (
        <Suspense fallback={<p>Loading room…</p>}>
          <LiveRoom
            roomId={QA_LIVEKIT_ROOM}
            title="QA attendance test"
            hostName="QA"
            onLeave={() => setJoined(false)}
          />
        </Suspense>
      ) : (
        <button className="btn btn-primary" onClick={() => setJoined(true)}>
          Join QA attendance room
        </button>
      )}
    </main>
  );
}
