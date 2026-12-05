import { useQuery } from "@tanstack/react-query";
import { useEffect, useState } from "react";
import { toast } from "sonner";
import { supabase } from "@/integrations/supabase/client";
import {
  registerProgramAsset,
  getProgramDownload,
  previewProgramAsset,
  reviewProgramAsset,
} from "@/lib/program-assets.functions";
import { useUserId } from "@/lib/community";
import type { Tables } from "@/integrations/supabase/types";
const failure = (e: unknown) =>
  toast.error(e instanceof Error ? e.message : "File action failed");
export function ProgramDownloadEditor({
  value,
  onChange,
}: {
  value: string[];
  onChange: (ids: string[]) => void;
}) {
  const me = useUserId(),
    [items, setItems] = useState<Tables<"program_assets">[]>([]),
    [busy, setBusy] = useState(false),
    [error, setError] = useState("");
  useEffect(() => {
    let active = true;
    setItems([]);
    if (me)
      void supabase
        .from("program_assets")
        .select("*")
        .eq("trainer_id", me)
        .order("created_at", { ascending: false })
        .then((r) => {
          if (!active) return;
          if (r.error) setError("Cannot load private files");
          else {
            setItems(r.data);
            setError("");
          }
        });
    return () => {
      active = false;
    };
  }, [me]);
  const upload = async (file?: File) => {
    if (!file || !me) return;
    if (file.size > 10485760 || file.type !== "application/pdf")
      return void toast.error("Use a plain PDF up to 10 MB");
    setBusy(true);
    try {
      const path = `${me}/${crypto.randomUUID()}.pdf`;
      const r = await supabase.storage
        .from("program-downloads")
        .upload(path, file, { contentType: "application/pdf", upsert: false });
      if (r.error) throw r.error;
      await registerProgramAsset({
        data: { path, title: file.name.replace(/\.pdf$/i, "").slice(0, 160) },
      });
      const rows = await supabase
        .from("program_assets")
        .select("*")
        .eq("trainer_id", me)
        .order("created_at", { ascending: false });
      if (rows.error) throw rows.error;
      setItems(rows.data);
      toast.success(
        "Private PDF submitted for independent review. Select it below to include it in this draft.",
      );
    } catch (e) {
      failure(e);
    } finally {
      setBusy(false);
    }
  };
  return (
    <fieldset className="card space-y-3 p-4" disabled={busy}>
      <legend className="font-semibold">Private downloadable guides</legend>
      <p className="text-sm">
        Plain PDFs only, up to 10 MB. Submitted evidence is immutable. An
        independent administrator must review each file before publication.
        Files are delivered only through expiring links to authorized members;
        downloaded copies cannot be recalled. Do not upload scripts or sensitive
        personal information.
      </p>
      <label>
        Upload PDF
        <input
          type="file"
          className="field"
          accept="application/pdf"
          onChange={(e) => void upload(e.target.files?.[0])}
        />
      </label>
      {error && <p role="alert">{error}</p>}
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
export function ProgramDownloads({
  ids,
  editionId,
  onCompletedChange,
  recordProgress = true,
}: {
  onCompletedChange?: (count: number) => void;
  recordProgress?: boolean;
  ids: string[];
  editionId: string;
}) {
  const [busy, setBusy] = useState<string | null>(null);
  const me = useUserId(),
    [completed, setCompleted] = useState<string[]>([]);
  useEffect(() => {
    let active = true;
    setCompleted([]);
    if (me)
      void supabase
        .from("program_download_progress")
        .select("asset_id")
        .eq("user_id", me)
        .eq("edition_id", editionId)
        .eq("completed", true)
        .then((r) => {
          if (active && !r.error) setCompleted(r.data.map((x) => x.asset_id));
        });
    return () => {
      active = false;
    };
  }, [editionId, me]);
  useEffect(() => {
    onCompletedChange?.(completed.length);
  }, [completed, onCompletedChange]);
  return ids.length > 0 ? (
    <section className="card space-y-3 p-4" aria-label="Included guides">
      <h3 className="font-semibold">
        Included guides · {completed.length}/{ids.length} complete
      </h3>
      <p className="text-sm">
        Download your personal copy. Sharing and redistribution require the
        creator’s permission.
      </p>
      {ids.map((id, i) => (
        <div key={id} className="flex flex-wrap gap-3 items-center">
          <label className="flex gap-2">
            <input
              type="checkbox"
              checked={completed.includes(id)}
              disabled={!!busy || !me || !recordProgress}
              onChange={async (e) => {
                const checked = e.target.checked;
                setBusy(id);
                try {
                  const r = await supabase.rpc("complete_program_download", {
                    p_edition: editionId,
                    p_asset: id,
                    p_completed: checked,
                  });
                  if (r.error) throw r.error;
                  setCompleted((v) =>
                    checked ? [...v, id] : v.filter((x) => x !== id),
                  );
                } catch (e) {
                  failure(e);
                } finally {
                  setBusy(null);
                }
              }}
            />
            Guide {i + 1} complete (manual/offline)
          </label>
          {(["view", "download"] as const).map((disposition) => (
            <button
              key={disposition}
              className="btn btn-outline mr-2"
              disabled={!!busy}
              onClick={async () => {
                setBusy(id);
                try {
                  const url = await getProgramDownload({
                    data: { editionId, assetId: id, disposition },
                  });
                  window.location.assign(url);
                } catch (e) {
                  failure(e);
                } finally {
                  setBusy(null);
                }
              }}
            >
              {disposition === "view" ? "View" : "Download"} guide {i + 1}
            </button>
          ))}
        </div>
      ))}
    </section>
  ) : null;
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
  const me = useUserId();
  const [busy, setBusy] = useState(false);
  const queue = useQuery({
    queryKey: ["program-pdf-review-queue", me],
    enabled: !!me,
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
    setBusy(true);
    try {
      await run();
      await queue.refetch();
    } catch (e) {
      failure(e);
    } finally {
      setBusy(false);
    }
  };
  function openPreview(assetId: string) {
    // Open inside the click event so browsers retain the user gesture.
    const tab = window.open("", "_blank");
    if (!tab) {
      toast.error("Allow a new tab to preview this PDF.");
      return;
    }
    tab.opener = null;
    void act(async () => {
      try {
        const url = await previewProgramAsset({ data: { id: assetId } });
        tab.location.replace(url);
      } catch (error) {
        tab.close();
        throw error;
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
        disabled={!me || busy}
      >
        Refresh files
      </button>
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
                        data: { id: asset.asset_id, status },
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
