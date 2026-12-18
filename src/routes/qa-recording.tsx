import { createFileRoute } from "@tanstack/react-router";
import { lazy, Suspense, useRef, useState } from "react";
import { useUserId } from "@/lib/community";
import { manageQaRecording } from "@/lib/qa-recording.functions";
import { QA_RECORDING_ROOM } from "@/lib/qa-recording-room";

const LiveRoom = lazy(() => import("@/components/LiveRoom"));
export const Route = createFileRoute("/qa-recording")({ component: QaRecording });

function QaRecording() {
  const owner = useUserId();
  return <section aria-labelledby="qa-recording-heading" className="mx-auto max-w-3xl space-y-3 p-5">
    <h1 id="qa-recording-heading" className="text-2xl font-bold">QA trainer-only recording</h1>
    {owner ? <Fixture key={owner} owner={owner} /> : <a className="btn btn-outline" href="/account">Sign in to the approved QA account</a>}
  </section>;
}

type Evidence = Awaited<ReturnType<typeof manageQaRecording>>;
function Fixture({ owner }: { owner: string }) {
  const [evidence, setEvidence] = useState<Evidence>();
  const [joined, setJoined] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [confirm, setConfirm] = useState(false);
  const lock = useRef(false);
  async function run(action: "read" | "start" | "close" | "import" | "cleanup") {
    if (lock.current) return;
    lock.current = true;
    setBusy(true);
    setError("");
    try {
      const result = await manageQaRecording({ data: { owner, action } });
      setEvidence(result);
      setConfirm(false);
      if (result.closed) setJoined(false);
    } catch {
      setEvidence(undefined);
      setJoined(false);
      setConfirm(false);
      setError("Could not confirm the QA action. Refresh the fixture before retrying.");
    } finally { lock.current = false; setBusy(false); }
  }
  return <div className="space-y-3">
    <p>Use synthetic video and audio only. The observer cannot publish or record. The video stays outside the member catalog.</p>
    <button type="button" className="btn btn-outline" disabled={busy} onClick={() => void run("read")}>Check recording fixture</button>
    {error && <p role="alert">{error}</p>}
    {busy && <p role="status">Confirming QA recording action…</p>}
    {evidence && <p role="status">Capture {evidence.capture} · import {evidence.importState}{evidence.cleaned ? " · clean" : evidence.closed ? " · room closed" : ""}</p>}
    {evidence && !evidence.closed && (joined ? <Suspense fallback={<p role="status">Loading QA room…</p>}>
      <LiveRoom roomId={QA_RECORDING_ROOM} title="QA recording room" hostName="QA trainer" onLeave={() => setJoined(false)} />
    </Suspense> : <button type="button" className="btn btn-primary" disabled={busy} onClick={() => setJoined(true)}>Join recording room</button>)}
    {evidence?.trainer && !evidence.cleaned && <div className="flex flex-wrap gap-2">
      {joined && !evidence.closed && ["idle","starting"].includes(evidence.capture) &&
        <button type="button" className="btn btn-outline" disabled={busy} onClick={() => void run("start")}>
          {evidence.capture === "starting" ? "Verify interrupted start" : "Start trainer-only recording"}
        </button>}
      {!evidence.closed && <button type="button" className="btn btn-outline" disabled={busy} onClick={() => void run("close")}>End QA room</button>}
      {evidence.capture === "completed" && evidence.importState !== "imported" &&
        <button type="button" className="btn btn-outline" disabled={busy} onClick={() => void run("import")}>Import private recording</button>}
      {evidence.cleanupAvailable && (confirm ?
        <>
          <button type="button" className="btn btn-outline" disabled={busy} onClick={() => void run("cleanup")}>Confirm cleanup of this synthetic recording</button>
          <button type="button" className="btn btn-outline" disabled={busy} onClick={() => setConfirm(false)}>Keep synthetic artifacts</button>
        </> :
        <button type="button" className="btn btn-outline" disabled={busy} onClick={() => setConfirm(true)}>Review fixture cleanup</button>)}
    </div>}
  </div>;
}
