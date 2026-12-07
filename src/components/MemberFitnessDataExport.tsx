import { useEffect, useId, useRef, useState } from "react";
import { supabase } from "@/integrations/supabase/client";

export function MemberFitnessDataExport({ userId }: { userId: string }) {
  return <FitnessDataExport key={userId} userId={userId}/>;
}
function FitnessDataExport({userId}:{userId:string}) {
  const heading = useId();
  const active = useRef<AbortController|null>(null);
  const [request, setRequest] = useState<AbortController>();
  const [status, setStatus] = useState<"idle" | "saved" | "error">("idle");

  useEffect(() => () => active.current?.abort(), []);

  async function download() {
    if(active.current)return;
    const controller = new AbortController();
    active.current=controller;
    setRequest(controller);
    setStatus("idle");
    try {
      const result = await supabase
        .rpc("export_my_fitness_data", {
          p_account: userId,
        })
        .abortSignal(controller.signal);
      if (controller.signal.aborted) return;
      if (result.error || !result.data)
        throw new Error("Data export unavailable");
      const { data, error } = await supabase.auth.getUser();
      if (controller.signal.aborted) return;
      if (error || data.user?.id !== userId) throw new Error("Account changed");
      const blob = new Blob([JSON.stringify(result.data, null, 2)], {
        type: "application/json",
      });
      const url = URL.createObjectURL(blob);
      const link = document.createElement("a");
      link.href = url;
      link.download = "tryumph-fitness-data.json";
      document.body.append(link);
      try {
        link.click();
      } finally {
        link.remove();
        window.setTimeout(URL.revokeObjectURL.bind(URL, url), 1000);
      }
      setStatus("saved");
    } catch {
      if (!controller.signal.aborted) setStatus("error");
    } finally {
      if (active.current===controller) active.current=null;
      if (!controller.signal.aborted) setRequest(undefined);
    }
  }

  return (
    <section className="card mb-6 space-y-3 p-5" aria-labelledby={heading}>
      <h2 id={heading} className="text-lg font-semibold">
        Download your fitness data
      </h2>
      <p className="text-sm text-muted-foreground">
        Save a JSON copy of your private goals, manual workout log, progress
        entries, core observations, earned Tryumphs, saved playback, personal calendar plans and reminders, matching answers, your volunteer listing, your own shared goal summaries and notification preferences. The file may contain sensitive information. Store it somewhere private. This is a fitness and preferences export, not a complete account or payment archive.
      </p>
      <button
        type="button"
        className="btn btn-outline"
        disabled={!!request}
        onClick={() => void download()}
      >
        {request ? "Preparing download…" : "Download fitness data"}
      </button>
      {status === "saved" && <p role="status">Your download was started.</p>}
      {status === "error" && (
        <p role="alert">Could not download your fitness data. Try again.</p>
      )}
    </section>
  );
}
