import { useQuery } from "@tanstack/react-query";
import { useEffect, useRef, useState } from "react";
import { asLocalCalendarInput } from "@/lib/member-calendar";
import {
  progressPhotoAngles,
  progressPhotoIdentity,
  progressPhotoKey,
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

type LoadedPhoto = {
  photo: ProgressPhotoIdentity;
  base64: string;
};

function PrivatePhotoImage({ photo, base64 }: LoadedPhoto) {
  return (
    <img
      className="max-h-96 max-w-full rounded"
      src={`data:image/webp;base64,${base64}`}
      alt={`Private ${photo.angle} progress photo from ${photo.takenOn}`}
    />
  );
}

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
  return <PhotoGallery key={userId} userId={userId}/>;
}
function PhotoGallery({userId}:{userId:string}) {
  const [open, setOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState("");
  const [failed, setFailed] = useState(false);
  const [preview, setPreview] = useState<LoadedPhoto & { owner: string }>();
  const [first, setFirst] = useState("");
  const [second, setSecond] = useState("");
  const [comparison, setComparison] = useState<{
    owner: string;
    images: [LoadedPhoto, LoadedPhoto];
  }>();
  const imageRequest = useRef<AbortController | null>(null);
  const mutationLock=useRef(false);
  useEffect(() => {
    setFirst("");
    setSecond("");
    setPreview(undefined);
    setComparison(undefined);
    return () => imageRequest.current?.abort();
  }, [userId]);
  const gallery = useQuery({
    queryKey: ["member-progress-photo-list", userId],
    gcTime: 0,
    retry: false,
    enabled: open,
    queryFn: ({ signal }) =>
      listProgressPhotos({ data: { owner: userId }, signal }),
  });
  async function change(run: () => Promise<void>) {
    if (mutationLock.current) return;
    mutationLock.current=true;
    setBusy(true);
    setNotice("");
    setFailed(false);
    try {
      await run();
    } catch {
      setFailed(true);
    } finally {
      mutationLock.current=false;
      setBusy(false);
    }
  }
  const today = asLocalCalendarInput(new Date().toISOString()).slice(0, 10);
  const listedPhotos = gallery.isSuccess ? gallery.data.photos : [];
  const findPhoto = (key: string) =>
    listedPhotos.find((photo) => progressPhotoKey(photo) === key);
  const left = findPhoto(first);
  const right = findPhoto(second);
  const visibleComparison =
    comparison?.owner === userId &&
    comparison.images.every(({ photo }) => !!findPhoto(progressPhotoKey(photo)))
      ? comparison
      : undefined;

  function clearImages() {
    imageRequest.current?.abort();
    setPreview(undefined);
    setComparison(undefined);
  }

  function loadImages<Result>(
    load: (signal: AbortSignal) => Promise<Result>,
    commit: (result: Result) => void,
  ) {
    if (busy) return;
    const controller = new AbortController();
    imageRequest.current?.abort();
    imageRequest.current = controller;
    void change(async () => {
      try {
        const result = await load(controller.signal);
        if (!controller.signal.aborted) commit(result);
      } catch (error) {
        if (!controller.signal.aborted) throw error;
      } finally {
        if (imageRequest.current === controller) imageRequest.current = null;
      }
    });
  }

  async function read(photo: ProgressPhotoIdentity, signal: AbortSignal) {
    const base64 = await readProgressPhoto({
      data: { ...photo, owner: userId },
      signal,
    });
    return { photo, base64 };
  }

  function remove(photo: ProgressPhotoIdentity) {
    if (!window.confirm("Permanently delete this private photo?")) return;
    void change(async () => {
      const key = progressPhotoKey(photo);
      clearImages();
      if (first === key) setFirst("");
      if (second === key) setSecond("");
      await deleteProgressPhoto({ data: { ...photo, owner: userId } });
      const result=await gallery.refetch();
      if(result.isError||result.data?.photos.some(item=>progressPhotoKey(item)===key))throw new Error("Deletion not confirmed");
      setNotice("Photo deleted.");
    });
  }
  return (
    <details
      className="card mb-6 space-y-4 p-5"
      onToggle={(event) => {
        setOpen(event.currentTarget.open);
        if (!event.currentTarget.open) {
          clearImages();
          setFirst("");
          setSecond("");
        }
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
      {open && gallery.isSuccess && !gallery.data.enabled && (
        <p>Private photo uploads are currently unavailable.</p>
      )}
      {open && gallery.isSuccess && gallery.data.enabled && (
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
                const result=await gallery.refetch();
                if(result.isError)throw new Error("Photo list unavailable");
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
          {listedPhotos.length > 1 && (
            <section className="space-y-3" aria-label="Compare private photos">
              <h3 className="font-semibold">Compare photos</h3>
              <form
                className="flex flex-wrap items-end gap-2"
                onSubmit={(event) => {
                  event.preventDefault();
                  if (!left || !right || first === second) return;
                  setPreview(undefined);
                  setComparison(undefined);
                  loadImages(
                    (signal) =>
                      Promise.all([read(left, signal), read(right, signal)]),
                    (images) => setComparison({ owner: userId, images }),
                  );
                }}
              >
                {(["First photo", "Second photo"] as const).map(
                  (label, index) => (
                    <label key={label} className="grid gap-1">
                      {label}
                      <select
                        className="field"
                        disabled={busy}
                        value={index === 0 ? first : second}
                        onChange={(event) => {
                          setComparison(undefined);
                          (index === 0 ? setFirst : setSecond)(
                            event.target.value,
                          );
                        }}
                      >
                        <option value="">Choose a photo</option>
                        {listedPhotos.map((photo, position) => {
                          const key = progressPhotoKey(photo);
                          const sameDateAndAngle = listedPhotos.filter(
                            (item) =>
                              item.takenOn === photo.takenOn &&
                              item.angle === photo.angle,
                          );
                          return (
                            <option
                              key={key}
                              value={key}
                              disabled={
                                index === 0 ? key === second : key === first
                              }
                            >
                              {photo.takenOn} · {photo.angle}
                              {sameDateAndAngle.length > 1
                                ? ` · Photo ${position + 1}`
                                : ""}
                            </option>
                          );
                        })}
                      </select>
                    </label>
                  ),
                )}
                <button
                  type="submit"
                  className="btn btn-primary"
                  disabled={busy || !left || !right || first === second}
                >
                  Compare selected photos
                </button>
              </form>
              {visibleComparison && (
                <>
                  <div className="grid gap-3 sm:grid-cols-2">
                    {visibleComparison.images.map((image) => (
                      <figure
                        key={progressPhotoKey(image.photo)}
                        className="space-y-1"
                      >
                        <figcaption className="text-sm">
                          {image.photo.takenOn} · {image.photo.angle}
                        </figcaption>
                        <PrivatePhotoImage {...image} />
                      </figure>
                    ))}
                  </div>
                  <button
                    type="button"
                    className="btn btn-outline"
                    onClick={() => setComparison(undefined)}
                  >
                    Close comparison
                  </button>
                </>
              )}
            </section>
          )}
          {!listedPhotos.length && <p>No private photos yet.</p>}
          {listedPhotos.map((photo) => {
            const key = progressPhotoKey(photo);
            const visiblePreview =
              preview?.owner === userId &&
              progressPhotoKey(preview.photo) === key
                ? preview
                : undefined;
            return (
              <div
                className="space-y-2 rounded border border-border p-3"
                key={key}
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
                      if (visiblePreview) {
                        setPreview(undefined);
                        return;
                      }
                      setComparison(undefined);
                      setPreview(undefined);
                      loadImages(
                        (signal) => read(photo, signal),
                        (image) => setPreview({ ...image, owner: userId }),
                      );
                    }}
                  >
                    {visiblePreview ? "Close photo" : "View photo"}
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
                {visiblePreview && <PrivatePhotoImage {...visiblePreview} />}
              </div>
            );
          })}
        </>
      )}
      {open && notice && <p role="status">{notice}</p>}
      {open && failed && (
        <p role="alert">
          Could not confirm the photo operation. Refresh the gallery before retrying.
        </p>
      )}
    </details>
  );
}
