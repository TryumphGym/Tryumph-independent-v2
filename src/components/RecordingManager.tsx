import { useQuery } from "@tanstack/react-query";
import { useEffect, useRef, useState } from "react";
import { supabase } from "@/integrations/supabase/client";
import { useUserId } from "@/lib/community";
import { retryRecordingImport } from "@/lib/recordings.functions";

const recordingRecoveryMessages = new Set([
  "Recording disabled for QA attendance",
  "An earlier recording import needs provider confirmation. Contact support before retrying.",
  "Bunny allocation could not be confirmed. Contact support before retrying.",
  "Import already running; retry after lease expiry",
]);

export function RecordingManager() {
  const owner = useUserId();
  return owner ? <RecordingList key={owner} owner={owner} /> : null;
}
function RecordingList({owner}:{owner:string}) {
  const lock=useRef(false);
  const mounted=useRef(false);
  useEffect(() => {
    mounted.current=true;
    return () => { mounted.current=false; };
  }, []);
  const [busy,setBusy]=useState<string|null>(null);
  const [feedback, setFeedback] = useState<{ message: string; failed?: true }>();
  const recordings=useQuery({
    queryKey:["creator-recordings",owner],gcTime:0,retry:false,
    queryFn:async({signal})=>{
      const result=await supabase.from("live_recordings")
        .select("egress_id,created_at,status,import_status,trainer_id")
        .eq("trainer_id",owner).order("created_at",{ascending:false}).abortSignal(signal);
      if (result.error || !Array.isArray(result.data)) throw new Error("Class recordings unavailable");
      return result.data.filter(row=>row.trainer_id===owner);
    },
  });
  async function retry(id:string) {
    if (lock.current || recordings.isFetching || !recordings.isSuccess ||
      !recordings.data.some((row) => row.egress_id === id && row.status === "completed" && row.import_status !== "ready")) return;
    lock.current = true;
    setBusy(id);
    setFeedback(undefined);
    try {
      // The import can commit before its response reaches this tab.
      const recoveryMessage = await retryRecordingImport({ data: { egressId: id, owner } })
        .then(() => undefined, (error: unknown) =>
          error instanceof Error && recordingRecoveryMessages.has(error.message) ? error.message : undefined,
        );
      if (!mounted.current) return;
      const refreshed = await recordings.refetch();
      if (!mounted.current) return;
      if (refreshed.isSuccess && refreshed.data.some((row) => row.egress_id === id && row.import_status === "ready")) {
        setFeedback({ message: "Recording submitted for review." });
      } else {
        setFeedback({
          message: recoveryMessage ?? (refreshed.isError
            ? "Could not confirm the import. Retry the recording status check before requesting another import."
            : "The recording import is not ready for review. Check the current status before retrying."),
          failed: true,
        });
      }
    } finally {
      lock.current = false;
      if (mounted.current) setBusy(null);
    }
  }
  return <section className="card space-y-3 p-5" aria-label="Class recordings">
    <h2 className="text-xl font-bold">Class recordings</h2>
    <p className="text-sm text-muted-foreground">Recordings are private until imported and approved. Failed imports can be retried without publishing them.</p>
    {recordings.isPending&&<p role="status">Loading class recordings…</p>}
    {feedback && <p role={feedback.failed ? "alert" : "status"}>{feedback.message}</p>}
    {recordings.isError&&<p role="alert">Class recordings unavailable. <button className="underline" type="button" onClick={() => { setFeedback(undefined); void recordings.refetch(); }} disabled={busy!==null||recordings.isFetching}>Retry recordings</button></p>}
    {recordings.isSuccess&&(!recordings.data.length?<p className="text-sm">No class recordings yet.</p>:recordings.data.map(row=><div className="flex flex-wrap items-center gap-3 rounded border p-3 text-sm" key={row.egress_id}>
      <span className="min-w-0 flex-1 break-words">{new Date(row.created_at).toLocaleString()} · {row.status} · {row.import_status==="ready"?"Submitted for review":row.import_status}</span>
      {row.status==="completed"&&row.import_status!=="ready"&&<button className="btn btn-outline" type="button" disabled={busy!==null||recordings.isFetching} onClick={()=>void retry(row.egress_id)}>{busy===row.egress_id?"Requesting import…":"Retry import"}</button>}
    </div>))}
  </section>;
}
