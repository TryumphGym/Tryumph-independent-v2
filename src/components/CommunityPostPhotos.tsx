import { useEffect, useRef, useState } from "react";
import { toast } from "sonner";
import { supabase } from "@/integrations/supabase/client";
import { useUserId } from "@/lib/community";
import {
  communityPhotoAvailability,
  prepareCommunityPhoto,
  finishCommunityPhoto,
  getCommunityPhoto,
  getPublicCommunityPhoto,
} from "@/lib/community-media.functions";
import { inspectCommunityImage } from "@/lib/community-images";
import { ReportContent } from "./ReportContent";
type Photo = { id: string; postId: string; alt: string; status: string };
export function CommunityPostPhotos({
  postId,
  canEdit,
  onChange,
}: {
  postId: string;
  canEdit: boolean;
  onChange: () => void;
}) {
  const me=useUserId();
  return <PostPhotoList key={`${me??"guest"}:${postId}`} postId={postId} canEdit={!!me&&canEdit} viewer={me} onChange={onChange}/>;
}
function PostPhotoList({postId,canEdit,viewer,onChange}:{postId:string;canEdit:boolean;viewer:string|null;onChange:()=>void}) {
  const lock=useRef(false);
  const mounted=useRef(true);
  const [photos, setPhotos] = useState<Photo[]>([]),
    [enabled, setEnabled] = useState(false),
    [alt, setAlt] = useState(""),
    [busy, setBusy] = useState(false),
    [version, setVersion] = useState(0),
    [loadError,setLoadError]=useState(false),
    [loading,setLoading]=useState(true);
  useEffect(()=>{mounted.current=true;return()=>{mounted.current=false;};},[]);
  useEffect(() => {
    let current=true;
    void communityPhotoAvailability().then(value=>{if(current)setEnabled(value);}).catch(()=>{if(current)setEnabled(false);});
    return()=>{current=false;};
  }, []);
  useEffect(() => {
    let active = true;
    setPhotos([]);setLoadError(false);setLoading(true);
    void Promise.resolve(supabase.rpc("read_post_photos", { p_posts: [postId] })).then((r) => {
      if(!active)return;
      if(r.error||!Array.isArray(r.data)){setLoadError(true);return;}
      setPhotos((r.data as unknown as Photo[]).filter(p=>p.postId===postId));
    }).catch(()=>{if(active)setLoadError(true);}).finally(()=>{if(active)setLoading(false);});
    return () => {
      active = false;
    };
  }, [postId, version]);
  const refresh = () => {
    if(!mounted.current)return;
    setVersion((n) => n + 1);
    onChange();
  };
  const upload = async (file?: File) => {
    if (!file||!canEdit||!enabled||loading||loadError||!alt.trim()||photos.length>=4||lock.current)return;
    lock.current=true;setBusy(true);
    try {
      const b = new Uint8Array(await file.arrayBuffer()),
        meta = inspectCommunityImage(b);
      const ext =
        meta.type === "image/jpeg"
          ? "jpg"
          : meta.type === "image/png"
            ? "png"
            : "webp";
      if(!mounted.current)return;
      const ticket = await prepareCommunityPhoto({
        data: { postId, alt, ext },
      });
      if(!mounted.current)return;
      const r = await supabase.storage
        .from("community-photo-uploads")
        .upload(ticket.path, file, { contentType: meta.type, upsert: false });
      if (r.error) throw new Error("Image upload did not finish");
      if(!mounted.current)return;
      const result = await finishCommunityPhoto({ data: { id: ticket.id } });
      if(!mounted.current)return;
      toast.success(
        result.status === "approved"
          ? "Photo approved."
          : "Photo remains private for review.",
      );
      setAlt("");
      refresh();
    } catch (e) {
      if(mounted.current){toast.error(e instanceof Error ? e.message : "Photo upload failed");refresh();}
    } finally {
      lock.current=false;if(mounted.current)setBusy(false);
    }
  };
  return (
    <section aria-label="Post photos" className="mt-3 space-y-3">
      {loading&&<p role="status">Loading post photos…</p>}
      {loadError&&<p role="alert">Post photos unavailable. <button type="button" className="underline" onClick={()=>setVersion(n=>n+1)}>Retry photos</button></p>}
      <div className="grid grid-cols-2 gap-2">
        {photos.map((p) => (
          <figure key={p.id}>
            {p.status === "approved" ? (
              <AuthorizedPhoto id={p.id} />
            ) : (
              <p className="rounded border p-3 text-sm">
                Photo{" "}
                {p.status === "specialist"
                  ? "held for specialist review"
                  : p.status}{" "}
                · Your post stays private while attachments await approval.
              </p>
            )}
            {canEdit && (
              <div className="flex flex-wrap gap-2">
                <button
                  className="text-xs underline"
                  type="button"
                  disabled={busy||loading||loadError}
                  onClick={async () => {
                    if(lock.current)return;
                    lock.current=true;setBusy(true);
                    try {const r=await supabase.rpc("remove_post_photo",{p_photo:p.id});if(r.error)throw r.error;refresh();}
                    catch {if(mounted.current)toast.error("Photo removal could not be confirmed. Refresh and retry.");}
                    finally{lock.current=false;if(mounted.current)setBusy(false);}
                  }}
                >
                  Remove photo
                </button>
                {p.status === "pending" && (
                  <button
                    className="text-xs underline"
                    type="button"
                    disabled={busy||loading||loadError}
                    onClick={async () => {
                      if(lock.current)return;
                      lock.current=true;setBusy(true);
                      try {
                        await finishCommunityPhoto({ data: { id: p.id } });
                        refresh();
                      } catch (e) {
                        if(mounted.current)toast.error(
                          e instanceof Error ? e.message : "Review unavailable",
                        );
                      } finally {
                        lock.current=false;if(mounted.current)setBusy(false);
                      }
                    }}
                  >
                    Retry review
                  </button>
                )}
              </div>
            )}
          </figure>
        ))}
      </div>
      {viewer&&!canEdit&&!loadError&&photos.some(p=>p.status==="approved")&&<ReportContent targetType="post" targetId={postId} label="Report photo or post"/>}
      {canEdit && enabled && (
        <details>
          <summary className="cursor-pointer text-sm font-semibold">
            Add or replace photos
          </summary>
          <p className="my-2 text-xs">
            Up to four photos per post, each up to 8 MB. Remove an old photo to
            replace it. Photos are processed and reviewed before the post is
            published. Never upload private documents or personal information.
          </p>
          <label>
            Image description
            <input
              className="field"
              maxLength={300}
              value={alt}
              disabled={busy}
              onChange={(e) => setAlt(e.target.value)}
              placeholder="Describe the image for people using screen readers"
            />
          </label>
          <label>
            Add photo
            <input
              className="field"
              type="file"
              accept="image/jpeg,image/png,image/webp"
              disabled={busy || loading || loadError || !alt.trim() || photos.length>=4}
              onChange={(e) => {const file=e.target.files?.[0];e.target.value="";void upload(file);}}
            />
          </label>
        </details>
      )}
    </section>
  );
}
export function AuthorizedPhoto({
  id,
  review = false,
}: {
  id: string;
  review?: boolean;
}) {
  const me=useUserId();
  return <PhotoForViewer key={`${me??"guest"}:${id}:${review}`} id={id} review={review} viewer={me}/>;
}
function PhotoForViewer({id,review,viewer}:{id:string;review:boolean;viewer:string|null}) {
  const [image, setImage] = useState<Awaited<
      ReturnType<typeof getCommunityPhoto>
    > | null>(null),
    [error, setError] = useState(false),[attempt,setAttempt]=useState(0);
  useEffect(() => {
    let active = true;
    setImage(null);
    setError(false);
    void (
      viewer
        ? getCommunityPhoto({ data: { id, review } })
        : getPublicCommunityPhoto({ data: { id } })
    )
      .then((r) => {
        if (active) setImage(r);
      })
      .catch(() => {
        if (active) setError(true);
      });
    return () => {
      active = false;
    };
  }, [id, viewer, review, attempt]);
  return image ? (
    <a href={image.url} target="_blank" rel="noopener noreferrer">
      <img
        src={image.thumbnail}
        alt={image.alt}
        loading="lazy"
        referrerPolicy="no-referrer"
        className="max-h-80 w-full rounded-lg object-contain"
      />
    </a>
  ) : error ? (
    <p role="alert" className="text-xs">
      Photo unavailable. <button type="button" className="underline" onClick={()=>setAttempt(n=>n+1)}>Retry photo access</button>
    </p>
  ) : (
    <p role="status" className="text-xs">
      Loading photo…
    </p>
  );
}
