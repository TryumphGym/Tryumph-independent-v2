import { useEffect, useRef, useState } from "react";
import { useUserId } from "@/lib/community";
import { supabase } from "@/integrations/supabase/client";
import type { ContentReportReason } from "@/lib/content-report";
import { toast } from "sonner";

const db = supabase;
export type ReportTarget =
  "trainer" | "user" | "post" | "comment" | "message" | "trainer_review" | "trybe" | "store_listing";
type ReportProps = {
  targetType: ReportTarget | "progress_photo";
  targetId: string;
  label?: string;
  reportPhoto?: (reason: ContentReportReason) => Promise<void>;
};
export function ReportContent(props: ReportProps) {
  const owner = useUserId();
  return <ReportEditor key={JSON.stringify([owner,props.targetType,props.targetId])} {...props} owner={owner}/>;
}
function ReportEditor({targetType,targetId,label="Report",owner,reportPhoto}: ReportProps & {owner:string|null}) {
  const [open, setOpen] = useState(false);
  const [reason, setReason] = useState<ContentReportReason>("inappropriate_content");
  const [details, setDetails] = useState("");
  const [busy, setBusy] = useState(false);
  const lock = useRef(false);
  const mounted = useRef(false);
  useEffect(() => {
    mounted.current = true;
    return () => { mounted.current = false; };
  }, []);
  const submit = async () => {
    if (lock.current) return;
    if (!owner) { toast.error("Please sign in to report content."); return; }
    lock.current = true;
    setBusy(true);
    try {
      const {data:{user},error:authError} = await supabase.auth.getUser();
      if (!mounted.current) return;
      if (authError || user?.id !== owner) throw new Error("Account changed");
      if (targetType === "progress_photo") {
        if (!reportPhoto) throw new Error("Photo report unavailable");
        await reportPhoto(reason);
      } else {
        const {error} = targetType==="trybe" ? await db.rpc("report_trybe_for_account",{p_owner:owner,p_trybe:targetId,p_reason:reason,p_details:details.trim().slice(0,2000)}) : await db.from("content_reports").insert({
        reporter_id: owner,
        target_type: targetType,
        target_id: targetId,
        reason,
        details: details.trim().slice(0,2000),
      });
        if (error) throw error;
      }
      if (!mounted.current) return;
      toast.success("Report sent to Tryumph's safety review queue.");
      setOpen(false);
      setReason("inappropriate_content");
      setDetails("");
    } catch {
      if (mounted.current) toast.error("Report could not be submitted. Please try again.");
    } finally {
      lock.current = false;
      if (mounted.current) setBusy(false);
    }
  };
  return (
    <span className="inline-block">
      <button
        type="button"
        className="text-xs text-muted-foreground underline"
        disabled={busy}
        onClick={() => setOpen(!open)}
      >
        {label}
      </button>
      {open && (
        <span className="mt-2 block rounded-lg border p-3">
          <label className="block text-xs">
            Why are you reporting this?
            <select
              className="field mt-1"
              value={reason}
              disabled={busy}
              onChange={(e) => setReason(e.target.value as ContentReportReason)}
            >
              <option value="inappropriate_content">
                Inappropriate content
              </option>
              <option value="harassment">Harassment or bullying</option>
              <option value="unsafe_fitness_advice">
                Unsafe fitness advice
              </option>
              <option value="misrepresentation">
                Misrepresentation or fraud
              </option>
              <option value="spam">Spam or advertising abuse</option>
              <option value="other">Other concern</option>
            </select>
          </label>
          {targetType === "progress_photo" ? (
            <p className="mt-2 text-xs">The safety team receives the selected reason and a reference only. No image or notes are attached.</p>
          ) : <textarea
            className="field mt-2"
            aria-label="Optional report details"
            placeholder="Optional details for our review team"
            disabled={busy}
            maxLength={2000}
            value={details}
            onChange={(e) => setDetails(e.target.value)}
          />}
          <span className="mt-2 flex gap-2">
            <button
              className="btn btn-primary"
              type="button"
              disabled={busy}
              onClick={() => void submit()}
            >
              Submit report
            </button>
            <button
              className="btn btn-ghost"
              type="button"
              disabled={busy}
              onClick={() => setOpen(false)}
            >
              Cancel
            </button>
          </span>
        </span>
      )}
    </span>
  );
}
