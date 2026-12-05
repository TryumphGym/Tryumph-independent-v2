import { useQuery } from "@tanstack/react-query";
import { useState } from "react";
import { asLocalCalendarInput } from "@/lib/member-calendar";
import {
  progressPhotoAngles,
  progressPhotoIdentity,
  progressPhotoMaxDimension,
  progressPhotoOriginalLimit,
  type ProgressPhotoIdentity,
} from "@/lib/member-progress-photos";
import {
  deleteProgressPhoto,
  listProgressPhotos,
  readProgressPhoto,
  saveProgressPhoto,
} from "@/lib/member-progress-photos.functions";

async function webpFor(file: File) {
  if (
    file.size > progressPhotoOriginalLimit ||
    !["image/jpeg", "image/png", "image/webp"].includes(file.type)
  ) {
    throw new Error("Unsupported photo");
  }
  const bitmap = await createImageBitmap(file);
  try {
    const scale = Math.min(
      1,
      progressPhotoMaxDimension / Math.max(bitmap.width, bitmap.height),
    );
    const canvas = document.createElement("canvas");
    canvas.width = Math.max(1, Math.round(bitmap.width * scale));
    canvas.height = Math.max(1, Math.round(bitmap.height * scale));
    const context = canvas.getContext("2d");
    if (!context) throw new Error("Photo conversion unavailable");
    context.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
    const encoded = canvas.toDataURL("image/webp", 0.8);
    if (!encoded.startsWith("data:image/webp;base64,"))
      throw new Error("Photo conversion failed");
    return encoded.slice("data:image/webp;base64,".length);
  } finally {
    bitmap.close();
  }
}

export function MemberProgressPhotos({ userId }: { userId: string }) {
  const [open, setOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState("");
  const [failed, setFailed] = useState(false);
  const [preview, setPreview] = useState<{ id: string; base64: string }>();
  const gallery = useQuery({
    queryKey: ["member-progress-photo-list", userId],
    gcTime: 0,
    retry: false,
    enabled: open,
    queryFn: ({ signal }) =>
      listProgressPhotos({ data: { owner: userId }, signal }),
  });
  async function change(run: () => Promise<void>) {
    if (busy) return;
    setBusy(true);
    setNotice("");
    setFailed(false);
    try {
      await run();
    } catch {
      setFailed(true);
    } finally {
      setBusy(false);
    }
  }
  const today = asLocalCalendarInput(new Date().toISOString()).slice(0, 10);
  function remove(photo: ProgressPhotoIdentity) {
    if (!window.confirm("Permanently delete this private photo?")) return;
    void change(async () => {
      setPreview(undefined);
      await deleteProgressPhoto({ data: { ...photo, owner: userId } });
      await gallery.refetch();
      setNotice("Photo deleted.");
    });
  }
  return (
    <details
      className="card mb-6 space-y-4 p-5"
      onToggle={(event) => {
        setOpen(event.currentTarget.open);
        if (!event.currentTarget.open) setPreview(undefined);
      }}
    >
      <summary className="cursor-pointer font-semibold">
        Private progress photos
      </summary>
      {open && gallery.isPending && (
        <p role="status">Loading private photos…</p>
      )}
      {open && gallery.isError && (
        <button
          type="button"
          className="btn btn-outline"
          onClick={() => void gallery.refetch()}
        >
          Retry private photos
        </button>
      )}
      {open && gallery.data?.enabled === false && (
        <p>Private photo uploads are currently unavailable.</p>
      )}
      {open && gallery.data?.enabled && (
        <>
          <p className="text-sm">Only your account can view these photos.</p>
          <form
            className="grid gap-2"
            onSubmit={(event) => {
              event.preventDefault();
              const form = event.currentTarget;
              const data = new FormData(form);
              const file = data.get("photo");
              if (!(file instanceof File) || !file.size) return;
              void change(async () => {
                const photo = progressPhotoIdentity.parse({
                  id: crypto.randomUUID(),
                  takenOn: data.get("date"),
                  angle: data.get("angle"),
                });
                const webp = await webpFor(file);
                await saveProgressPhoto({
                  data: { ...photo, owner: userId, webp },
                });
                form.reset();
                await gallery.refetch();
                setNotice("Photo saved.");
              });
            }}
          >
            <label>
              Photo{" "}
              <input
                name="photo"
                type="file"
                accept="image/jpeg,image/png,image/webp"
                required
                disabled={busy}
              />
            </label>
            <label>
              Date{" "}
              <input
                name="date"
                className="field block"
                type="date"
                defaultValue={today}
                min="1900-01-01"
                max={today}
                required
                disabled={busy}
              />
            </label>
            <label>
              View{" "}
              <select name="angle" className="field block" disabled={busy}>
                {progressPhotoAngles.map((angle) => (
                  <option key={angle} value={angle}>
                    {angle}
                  </option>
                ))}
              </select>
            </label>
            <button className="btn btn-primary" type="submit" disabled={busy}>
              Save private photo
            </button>
          </form>
          {!gallery.data.photos.length && <p>No private photos yet.</p>}
          {gallery.data.photos.map((photo) => (
            <div
              className="space-y-2 rounded border border-border p-3"
              key={photo.id}
            >
              <p>
                {photo.takenOn} · {photo.angle}
              </p>
              <div className="flex flex-wrap gap-2">
                <button
                  className="btn btn-outline"
                  type="button"
                  disabled={busy}
                  onClick={() => {
                    if (preview?.id === photo.id) {
                      setPreview(undefined);
                      return;
                    }
                    void change(async () => {
                      const base64 = await readProgressPhoto({
                        data: { ...photo, owner: userId },
                      });
                      setPreview({ id: photo.id, base64 });
                    });
                  }}
                >
                  {preview?.id === photo.id ? "Close photo" : "View photo"}
                </button>
                <button
                  className="btn btn-outline"
                  type="button"
                  disabled={busy}
                  onClick={() => remove(photo)}
                >
                  Delete photo
                </button>
              </div>
              {preview?.id === photo.id && (
                <img
                  className="max-h-96 max-w-full rounded"
                  src={`data:image/webp;base64,${preview.base64}`}
                  alt={`Private ${photo.angle} progress photo from ${photo.takenOn}`}
                />
              )}
            </div>
          ))}
        </>
      )}
      {open && notice && <p role="status">{notice}</p>}
      {open && failed && (
        <p role="alert">
          Could not update the photo. Choose a valid photo and try again.
        </p>
      )}
    </details>
  );
}
