import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import {
  DataPacket_Kind,
  RoomEvent,
  type RemoteParticipant,
  type Room,
} from "livekit-client";
import { useEffect, useRef, useState } from "react";
import {
  getLiveWaterBreakState,
  setLiveWaterBreakState,
} from "@/lib/live-water-break.functions";
import { LiveWaterBreakSponsor } from "./LiveWaterBreakSponsor";

const topic = "tryumph.water-break";
const resumeSignal =
  /^resume:([0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12})$/i;

type BreakState = NonNullable<
  Awaited<ReturnType<typeof getLiveWaterBreakState>>
>;
type Snapshot = BreakState & { localEnd: number };
type Change = { action: "start" | "resume"; breakId: string };

function snapshot(state: BreakState, requestedAt: number): Snapshot {
  const remaining =
    Date.parse(state.endsAt ?? "") - Date.parse(state.serverTime);
  return {
    ...state,
    // Use the request's start so network delay cannot extend the sponsor window.
    localEnd:
      requestedAt +
      (Number.isFinite(remaining)
        ? Math.max(0, Math.min(remaining, 60_000))
        : 0),
  };
}

export function LiveWaterBreak({
  sessionId,
  accountId,
  room,
  hostControls,
  connectionEpoch,
}: {
  sessionId: string;
  accountId: string;
  room: Room;
  hostControls: boolean;
  connectionEpoch: number;
}) {
  const read = useServerFn(getLiveWaterBreakState);
  const update = useServerFn(setLiveWaterBreakState);
  const client = useQueryClient();
  const key = ["live-water-break", accountId, sessionId, connectionEpoch];
  const mounted = useRef(false);
  const pending = useRef<Change | null>(null);
  const lock = useRef(false);
  const [now, setNow] = useState(Date.now);
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState("");
  const [stoppedBreaks, setStoppedBreaks] = useState<ReadonlySet<string>>(
    () => new Set(),
  );
  const state = useQuery({
    queryKey: key,
    queryFn: async ({ signal }) => {
      const requestedAt = Date.now();
      const result = await read({ data: { sessionId }, signal });
      return result && snapshot(result, requestedAt);
    },
    retry: false,
    gcTime: 0,
    refetchInterval: ({ state: query }) =>
      query.data === null ? false : query.data?.breakId ? 1_500 : 5_000,
  });

  useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
    };
  }, []);

  useEffect(() => {
    const invalidate = (
      bytes: Uint8Array,
      sender?: RemoteParticipant,
      kind?: DataPacket_Kind,
      channel?: string,
    ) => {
      if (
        channel !== topic ||
        kind !== DataPacket_Kind.RELIABLE ||
        !sender?.permissions?.canPublishData ||
        !sender.permissions.canPublish ||
        bytes.length > 48
      )
        return;
      const message = new TextDecoder().decode(bytes);
      const resumedId = resumeSignal.exec(message)?.[1];
      if (!resumedId && message !== "refresh") return;
      if (resumedId)
        setStoppedBreaks((previous) => new Set(previous).add(resumedId));
      void client.invalidateQueries({
        queryKey: ["live-water-break", accountId, sessionId, connectionEpoch],
      });
    };
    room.on(RoomEvent.DataReceived, invalidate);
    return () => {
      room.off(RoomEvent.DataReceived, invalidate);
    };
  }, [accountId, client, connectionEpoch, room, sessionId]);

  const localEnd = state.data?.localEnd ?? 0;
  useEffect(() => {
    setNow(Date.now());
    if (localEnd <= Date.now()) return;
    const tick = window.setInterval(() => setNow(Date.now()), 1_000);
    const expiry = window.setTimeout(
      () => setNow(Date.now()),
      localEnd - Date.now(),
    );
    return () => {
      window.clearInterval(tick);
      window.clearTimeout(expiry);
    };
  }, [localEnd]);

  function signal(message: string) {
    if (!room.localParticipant.permissions?.canPublishData) return;
    void room.localParticipant
      .publishData(new TextEncoder().encode(message), {
        reliable: true,
        topic,
      })
      .catch(() => undefined);
  }

  async function change(action: Change["action"], observed?: string) {
    if (lock.current || !hostControls || state.data?.isHost !== true) return;

    const request: Change =
      action === "resume" && observed
        ? { action, breakId: observed }
        : pending.current?.action === "start"
          ? pending.current
          : { action: "start", breakId: crypto.randomUUID() };
    pending.current = request;
    lock.current = true;
    setBusy(true);
    setNotice("");
    if (request.action === "resume") {
      // Stop optional media on this connection even if the server is slow.
      setStoppedBreaks((previous) => new Set(previous).add(request.breakId));
      signal(`resume:${request.breakId}`);
    }
    try {
      const requestedAt = Date.now();
      const saved = await update({ data: { sessionId, ...request } });
      if (!mounted.current) return;
      await client.cancelQueries({ queryKey: key });
      if (!mounted.current) return;
      client.setQueryData(key, saved && snapshot(saved, requestedAt));
      pending.current = null;
      signal(
        request.action === "resume" ? `resume:${request.breakId}` : "refresh",
      );
    } catch {
      if (mounted.current) {
        setNotice(
          "The water-break change could not be confirmed. Keep teaching or try again.",
        );
        void state.refetch();
      }
    } finally {
      lock.current = false;
      if (mounted.current) setBusy(false);
    }
  }

  const canonicalBreak =
    state.isSuccess && localEnd > Math.max(now, Date.now())
      ? state.data?.breakId
      : null;
  const activeBreak =
    canonicalBreak && !stoppedBreaks.has(canonicalBreak)
      ? canonicalBreak
      : null;
  const readUnavailable = hostControls && state.isError;
  if (
    (!state.data || (!hostControls && !activeBreak)) &&
    !notice &&
    !readUnavailable
  )
    return null;

  return (
    <section aria-label="Class water break" className="space-y-2 px-4 pb-3">
      {hostControls && state.data?.isHost && (
        <button
          className="btn btn-outline"
          type="button"
          disabled={busy || !state.isSuccess}
          onClick={() =>
            void change(
              canonicalBreak ? "resume" : "start",
              canonicalBreak ?? undefined,
            )
          }
        >
          {canonicalBreak ? "Resume Workout" : "Start Water Break"}
        </button>
      )}
      {(notice || readUnavailable) && (
        <p role="alert">
          {notice ||
            "Water-break controls are unavailable. The live classroom can continue."}
        </p>
      )}
      {activeBreak && (
        <>
          <p role="status" className="text-sm font-semibold">
            Water break. The live classroom stays connected.
          </p>
          {!hostControls && (
            <LiveWaterBreakSponsor
              key={activeBreak}
              sessionId={sessionId}
              breakId={activeBreak}
              remainingSeconds={Math.max(
                0,
                Math.floor((localEnd - Math.max(now, Date.now())) / 1_000),
              )}
            />
          )}
        </>
      )}
    </section>
  );
}
