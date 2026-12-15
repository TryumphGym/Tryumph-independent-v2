import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useEffect, useRef, useState } from "react";
import { toast } from "sonner";
import { supabase } from "@/integrations/supabase/client";
import {
  registerProgramAsset,
  getProgramDownload,
  previewProgramAsset,
  reviewProgramAsset,
} from "@/lib/program-assets.functions";
import { useUserId } from "@/lib/community";
const failure = (e: unknown) =>
  toast.error(e instanceof Error ? e.message : "File action failed");
type EditorProps = { value: string[]; onChange: (ids: string[]) => void };
export function ProgramDownloadEditor(props: EditorProps) {
  const owner = useUserId();
  return owner ? <ProgramDownloadsForEditor key={owner} owner={owner} {...props} /> : null;
}

function ProgramDownloadsForEditor({ value, onChange, owner }: EditorProps & { owner: string }) {
  const active = useRef(false);
  const uploading = useRef(false);
  const [busy, setBusy] = useState(false);
  const [feedback, setFeedback] = useState<{ text: string; error: boolean }>();
  const files = useQuery({
    queryKey: ["program-pdf-trainer-files", owner],
    gcTime: 0,
    retry: false,
    queryFn: async ({ signal }) => {
      const result = await supabase.from("program_assets").select("*")
        .eq("trainer_id", owner).order("created_at", { ascending: false }).abortSignal(signal);
      if (result.error) throw result.error;
      return result.data;
    },
  });
  const items = files.isSuccess ? files.data : [];
  useEffect(() => {
    active.current = true;
    return () => { active.current = false; };
  }, []);

  async function upload(file?: File) {
    if (!file || uploading.current) return;
    if (file.size > 10485760 || file.type !== "application/pdf") {
      setFeedback({ text: "Use a plain PDF up to 10 MB.", error: true });
      return;
    }
    uploading.current = true;
    setBusy(true);
    setFeedback(undefined);
    try {
      const auth = await supabase.auth.getUser();
      if (!active.current) return;
      if (auth.error || auth.data.user?.id !== owner || auth.data.user.is_anonymous)
        throw new Error("Your account changed. Open the editor again.");
      const path = `${owner}/${crypto.randomUUID()}.pdf`;
      const result = await supabase.storage.from("program-downloads")
        .upload(path, file, { contentType: "application/pdf", upsert: false });
      if (result.error) throw new Error("Could not save the PDF. Try uploading again.");
      if (!active.current) return;
      await registerProgramAsset({
        data: { owner, path, title: file.name.replace(/\.pdf$/i, "").trim().slice(0, 160) || "Program guide" },
      });
      if (!active.current) return;
      setFeedback({ text: "PDF submitted for independent review. Select it to include it in this draft.", error: false });
      await files.refetch();
    } catch (error) {
      if (active.current)
        setFeedback({ text: error instanceof Error ? error.message : "Could not submit the PDF.", error: true });
    } finally {
      uploading.current = false;
      if (active.current) setBusy(false);
    }
  }
  return (
    <fieldset className="card space-y-3 p-4" disabled={busy}>
      <legend className="font-semibold">Private downloadable guides and printable worksheets</legend>
      <p className="text-sm">
        Plain PDFs only, up to 10 MB. Submitted evidence is immutable. An
        independent administrator must review each file before publication.
        Files are delivered only through expiring links to authorized members;
        downloaded copies cannot be recalled. Do not upload scripts or sensitive
        personal information. Use printable PDFs for worksheets, exercise logs or reference guides when appropriate.
      </p>
      <label>
        Upload PDF
        <input
          type="file"
          className="field"
          accept="application/pdf"
          onChange={(event) => {
            const file = event.target.files?.[0];
            event.target.value = "";
            void upload(file);
          }}
        />
      </label>
      {busy && <p role="status">Submitting private PDF…</p>}
      {feedback && <p role={feedback.error ? "alert" : "status"}>{feedback.text}</p>}
      {files.isFetching && <p role="status">Loading private files…</p>}
      {files.isError && <div className="space-y-2">
        <p role="alert">Cannot load private files.</p>
        <button type="button" className="btn btn-outline" onClick={() => void files.refetch()}>Retry private files</button>
      </div>}
      {files.isSuccess && !items.length && <p>No private PDF files in this library.</p>}
      {items.map((a) => (
        <label key={a.id} className="flex gap-2">
          <input
            type="checkbox"
            checked={value.includes(a.id)}
            onChange={(e) =>
              onChange(
                e.target.checked
                  ? [...value, a.id]
                  : value.filter((id) => id !== a.id),
              )
            }
          />
          {a.title} · {a.review_status}
        </label>
      ))}
    </fieldset>
  );
}
type ProgramDownloadProps = {
  onCompletedChange?: (count: number) => void;
  recordProgress?: boolean;
  ids: string[];
  editionId: string;
};

export function ProgramDownloads(props: ProgramDownloadProps) {
  const me = useUserId();
  if (props.ids.length === 0) return null;
  return (
    <ProgramDownloadsForViewer
      key={`${me}:${props.editionId}`}
      {...props}
      me={me}
    />
  );
}

function ProgramDownloadsForViewer({
  ids,
  editionId,
  onCompletedChange,
  recordProgress = true,
  me,
}: ProgramDownloadProps & { me: string | null }) {
  const [busy, setBusy] = useState(false);
  const [preview, setPreview] = useState<{ id: string; url: string }>();
  const active = useRef(false);
  const showPreview = preview && ids.includes(preview.id);
  const queryClient = useQueryClient();
  const progressKey = ["program-download-progress", me, editionId];
  const progress = useQuery({
    queryKey: progressKey,
    enabled: !!me && recordProgress,
    gcTime: 0,
    queryFn: async ({ signal }) => {
      const result = await supabase
        .from("program_download_progress")
        .select("asset_id")
        .eq("user_id", me!)
        .eq("edition_id", editionId)
        .eq("completed", true)
        .abortSignal(signal);
      if (result.error) throw result.error;
      return result.data.map((item) => item.asset_id);
    },
  });
  const completed = recordProgress ? (progress.data ?? []) : [];
  const counted = ids.filter((id) => completed.includes(id)).length;

  useEffect(() => {
    active.current = true;
    return () => {
      active.current = false;
    };
  }, []);
  useEffect(() => {
    onCompletedChange?.(counted);
  }, [counted, onCompletedChange]);
  useEffect(() => () => onCompletedChange?.(0), [onCompletedChange]);

  async function confirmViewer() {
    const { data, error } = await supabase.auth.getUser();
    if (error || data.user?.id !== me)
      throw new Error("Sign in again to open this guide");
    return active.current;
  }

  async function toggleCompletion(id: string, complete: boolean) {
    setBusy(true);
    try {
      if (!(await confirmViewer())) return;
      const result = await supabase.rpc("complete_program_download", {
        p_edition: editionId,
        p_asset: id,
        p_completed: complete,
      });
      if (result.error) throw result.error;
      if (active.current)
        queryClient.setQueryData<string[]>(progressKey, (entries = []) =>
          complete
            ? [...new Set([...entries, id])]
            : entries.filter((entry) => entry !== id),
        );
    } catch (error) {
      if (active.current) failure(error);
    } finally {
      if (active.current) setBusy(false);
    }
  }

  async function openGuide(id: string, disposition: "view" | "download") {
    if (!me) return;
    setBusy(true);
    if (disposition === "view") setPreview(undefined);
    try {
      const raw = await getProgramDownload({
        data: { owner: me, editionId, assetId: id, disposition },
      });
      if (!active.current || !(await confirmViewer())) return;
      const url = new URL(raw);
      if (
        url.protocol !== "https:" ||
        url.username ||
        url.password ||
        url.origin === window.location.origin
      )
        throw new Error("Private file location unavailable");
      if (disposition === "view") setPreview({ id, url: url.href });
      else {
        // The storage response is signed for an attachment. Keep the program
        // open and suppress its address as a referrer to storage.
        const link = document.createElement("a");
        link.href = url.href;
        link.download = "";
        link.rel = "noreferrer";
        link.referrerPolicy = "no-referrer";
        document.body.append(link);
        try {
          link.click();
        } finally {
          link.remove();
        }
      }
    } catch (error) {
      if (active.current) failure(error);
    } finally {
      if (active.current) setBusy(false);
    }
  }
  return (
    <section className="card space-y-3 p-4" aria-label="Included guides">
      <h3 className="font-semibold">
        Included guides · {counted}/{ids.length} complete
      </h3>
      <p className="text-sm">
        Download your personal copy of a worksheet or workout log, then print it from your device’s PDF viewer. Opening or printing a file does not mark it complete. Sharing and redistribution require the creator’s permission.
      </p>
      {recordProgress && me && progress.isPending && (
        <p role="status">Loading guide completion…</p>
      )}
      {progress.isError && (
        <button
          type="button"
          className="btn btn-ghost"
          onClick={() => void progress.refetch()}
        >
          Retry guide completion
        </button>
      )}
      {ids.map((id, i) => (
        <div key={id} className="flex flex-wrap items-center gap-3">
          <label className="flex gap-2">
            <input
              type="checkbox"
              checked={completed.includes(id)}
              disabled={busy || !me || !recordProgress || !progress.isSuccess}
              onChange={(event) =>
                void toggleCompletion(id, event.currentTarget.checked)
              }
            />
            Guide {i + 1} complete (manual/offline)
          </label>
          {(["view", "download"] as const).map((disposition) => (
            <button
              key={disposition}
              type="button"
              className="btn btn-outline mr-2"
              disabled={busy || !me}
              onClick={() => void openGuide(id, disposition)}
            >
              {disposition === "view" ? "View" : "Download"} guide {i + 1}
            </button>
          ))}
        </div>
      ))}
      {showPreview && (
        <section className="space-y-2" aria-label="Private PDF viewer">
          <div className="flex flex-wrap items-center gap-3">
            <button
              type="button"
              className="btn btn-outline"
              onClick={() => setPreview(undefined)}
            >
              Close PDF viewer
            </button>
            <a
              className="underline"
              href={preview.url}
              target="_blank"
              rel="noopener noreferrer"
              referrerPolicy="no-referrer"
            >
              Open PDF in a new tab
            </a>
          </div>
          <iframe
            className="h-[65vh] min-h-80 w-full rounded border"
            title={`Program PDF guide ${ids.indexOf(preview.id) + 1}`}
            src={preview.url}
            referrerPolicy="no-referrer"
          />
        </section>
      )}
    </section>
  );
}
const scanLabels: Record<string, string> = {
  independent_reviewer: "Another administrator must review this file",
  storage_unavailable: "Storage object or version unavailable",
  awaiting_scan: "Quarantined · awaiting scan",
  rescan_required: "Storage version changed · rescan required",
  scan_rejected: "Rejected by scanner",
  scan_failed: "Scan failed · quarantined",
  approved_current: "Approved for the current file version",
  ready_for_review: "Clean scan · ready for independent review",
};

export function ProgramAssetAdmin() {
  const owner = useUserId();
  return owner ? <AssetsForReviewer key={owner} owner={owner} /> : null;
}
function AssetsForReviewer({ owner }: { owner: string }) {
  const [busy, setBusy] = useState(false);
  const acting = useRef(false);
  const mounted = useRef(false);
  const pendingTabs = useRef(new Set<Window>());
  useEffect(() => {
    mounted.current = true;
    const tabs = pendingTabs.current;
    return () => {
      mounted.current = false;
      for (const tab of tabs) tab.close();
      tabs.clear();
    };
  }, []);
  const queue = useQuery({
    queryKey: ["program-pdf-review-queue", owner],
    gcTime: 0,
    retry: false,
    queryFn: async ({ signal }) => {
      const result = await supabase
        .rpc("list_program_pdf_review_queue")
        .abortSignal(signal);
      if (result.error) throw result.error;
      return result.data;
    },
  });
  const act = async (run: () => Promise<unknown>) => {
    if (acting.current) return;
    acting.current = true;
    setBusy(true);
    try {
      await run();
      if (mounted.current) await queue.refetch();
    } catch (error) {
      if (mounted.current) failure(error);
    } finally {
      acting.current = false;
      if (mounted.current) setBusy(false);
    }
  };
  function openPreview(assetId: string) {
    if (acting.current) return;
    // Open inside the click event so browsers retain the user gesture.
    const tab = window.open("", "_blank");
    if (!tab) {
      toast.error("Allow a new tab to preview this PDF.");
      return;
    }
    tab.opener = null;
    pendingTabs.current.add(tab);
    void act(async () => {
      try {
        const url = await previewProgramAsset({ data: { id: assetId, owner } });
        if (mounted.current) tab.location.replace(url);
      } catch (error) {
        tab.close();
        throw error;
      } finally {
        pendingTabs.current.delete(tab);
      }
    });
  }
  return (
    <section className="card space-y-3 p-4">
      <h3 className="font-bold">Private PDF review · latest 100 files</h3>
      <p className="text-sm">
        Inspect each clean file independently before approving it. Revocation
        stops new delivery and unpublishes affected listings.
      </p>
      {queue.isPending && <p role="status">Loading the PDF review queue…</p>}
      {queue.isError && <p role="alert">Private asset report unavailable</p>}
      <button
        type="button"
        className="btn btn-outline"
        onClick={() => void queue.refetch()}
        disabled={busy || queue.isFetching}
      >
        {queue.isError ? "Retry files" : "Refresh files"}
      </button>
      {queue.isSuccess && !queue.data.length && <p>No PDFs in the review queue.</p>}
      {queue.isSuccess &&
        queue.data.map((asset) => {
          const mayPreview = ["ready_for_review", "approved_current"].includes(
            asset.scan_status,
          );
          return (
            <div key={asset.asset_id} className="border-t pt-3">
              <p>
                {asset.title} · {asset.review_status} · Trainer{" "}
                {asset.trainer_id}
              </p>
              <p className="text-sm" role="status">
                {scanLabels[asset.scan_status] ?? "Scan status unavailable"}
              </p>
              <button
                type="button"
                className="btn btn-ghost"
                disabled={busy || !mayPreview}
                onClick={() => openPreview(asset.asset_id)}
              >
                Review private PDF
              </button>
              {(["approved", "rejected"] as const).map((status) => (
                <button
                  type="button"
                  key={status}
                  className="btn btn-outline mr-2"
                  disabled={
                    busy ||
                    (status === "approved"
                      ? asset.scan_status !== "ready_for_review"
                      : asset.scan_status === "independent_reviewer")
                  }
                  onClick={() =>
                    void act(() =>
                      reviewProgramAsset({
                        data: { id: asset.asset_id, status, owner },
                      }),
                    )
                  }
                >
                  {status === "approved"
                    ? "Approve reviewed file"
                    : "Reject / revoke file"}
                </button>
              ))}
            </div>
          );
        })}
    </section>
  );
}
