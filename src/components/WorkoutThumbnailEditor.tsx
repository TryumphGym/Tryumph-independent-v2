import { useEffect, useState } from "react";
import { supabase } from "@/integrations/supabase/client";
import { ProgramImagePreview } from "./ProgramImagePreview";

export function WorkoutThumbnailEditor({
  owner,
  id,
}: {
  owner: string;
  id: string;
}) {
  const [images, setImages] = useState<{ id: string; created_at: string }[]>();
  const [selected, setSelected] = useState("");
  const [saved, setSaved] = useState("");
  const [revision, retry] = useState(0);
  const [error, setError] = useState("");
  const [status, setStatus] = useState("");
  const [saving, setSaving] = useState(false);
  useEffect(() => {
    const controller = new AbortController();
    void Promise.all([
      supabase
        .from("program_images")
        .select("id,created_at")
        .eq("trainer_id", owner)
        .eq("review_status", "approved")
        .order("created_at", { ascending: false })
        .abortSignal(controller.signal),
      supabase
        .from("workout_thumbnails")
        .select("image_id")
        .eq("video_id", id)
        .abortSignal(controller.signal)
        .maybeSingle(),
    ])
      .then(([assets, current]) => {
        if (controller.signal.aborted) return;
        if (assets.error || current.error) {
          setError("Could not load reviewed thumbnails.");
          return;
        }
        setImages(assets.data);
        setSaved(current.data?.image_id ?? "");
        setSelected(current.data?.image_id ?? "");
      })
      .catch(() => {
        if (!controller.signal.aborted)
          setError("Could not load reviewed thumbnails.");
      });
    return () => controller.abort();
  }, [id, owner, revision]);

  return (
    <section className="space-y-2" aria-label="Workout thumbnail">
      <h3 className="font-semibold">Workout thumbnail</h3>
      {!images && !error && <p role="status">Loading reviewed images…</p>}
      {error && (
        <p role="alert">
          {error}{" "}
          {!images && (
            <button
              type="button"
              className="underline"
              onClick={() => {
                setError("");
                retry((value) => value + 1);
              }}
            >
              Retry
            </button>
          )}
        </p>
      )}
      {images && (
        <>
          <p className="text-sm">
            Choose an independently approved image from your Studio image
            library. It will be visible on public workout cards.
          </p>
          {!images.length && (
            <p>
              No approved images yet. Upload an image in the Program Builder and
              submit it for review.
            </p>
          )}
          <label className="block">
            Thumbnail image
            <select
              className="field"
              value={selected}
              disabled={saving}
              onChange={(event) => setSelected(event.target.value)}
            >
              <option value="">Default workout thumbnail</option>
              {saved && !images.some((image) => image.id === saved) && (
                <option disabled value={saved}>
                  Previously selected image is unavailable
                </option>
              )}
              {images.map((image, index) => (
                <option key={image.id} value={image.id}>
                  Reviewed image {images.length - index} ·{" "}
                  {new Date(image.created_at).toLocaleDateString()}
                </option>
              ))}
            </select>
          </label>
          {images.some((image) => image.id === selected) && (
            <ProgramImagePreview key={selected} id={selected} />
          )}
          <button
            type="button"
            className="btn btn-outline"
            disabled={saving || selected === saved}
            onClick={async () => {
              setSaving(true);
              setError("");
              setStatus("");
              try {
                const result = await supabase.rpc("set_workout_thumbnail", {
                  p_owner: owner,
                  p_video: id,
                  p_image: selected || null,
                });
                if (result.error) throw result.error;
                setSaved(selected);
                setStatus("Workout thumbnail saved.");
              } catch {
                setError(
                  "Could not save this thumbnail. Check that the image is still approved.",
                );
              } finally {
                setSaving(false);
              }
            }}
          >
            Save thumbnail
          </button>
        </>
      )}
      {status && <p role="status">{status}</p>}
    </section>
  );
}
