import { useEffect, useRef, useState } from "react";
import {useQuery} from "@tanstack/react-query";
import {useUserId} from "@/lib/community";
import { supabase } from "@/integrations/supabase/client";
import { toast } from "sonner";
import {
  safeExternalUrl,
  validStoreItem,
  type StoreItem,
  type Program,
} from "@/lib/launch-features";

export function TrainerStoreManager() {
  const owner=useUserId();
  return owner?<StoreManagerForOwner key={owner} owner={owner}/>:<p role="status">Sign in as a trainer to manage your store.</p>;
}
function StoreManagerForOwner({owner}:{owner:string}) {
  const [title,setTitle]=useState(""),[description,setDescription]=useState(""),[price,setPrice]=useState(""),[link,setLink]=useState(""),[image,setImage]=useState("");
  const [kind,setKind]=useState<StoreItem["item_type"]>("product");
  const [busy,setBusy]=useState(false),[notice,setNotice]=useState(""),[failure,setFailure]=useState(false);
  const [editing,setEditing]=useState<string|null>(null),[photo,setPhoto]=useState<File|null>(null),[fileKey,setFileKey]=useState(0);
  const lock=useRef(false),mounted=useRef(true);
  useEffect(()=>{mounted.current=true;return()=>{mounted.current=false;};},[]);
  const items=useQuery({queryKey:["trainer-store-management",owner],gcTime:0,retry:false,queryFn:async({signal})=>{
    const result=await supabase.from("trainer_store_items").select("*").eq("trainer_id",owner).order("created_at",{ascending:false}).abortSignal(signal);
    if(result.error)throw result.error;
    return (result.data??[]).filter(row=>row.trainer_id===owner) as StoreItem[];
  }});
  function reset(){
    setEditing(null);setPhoto(null);setTitle("");setDescription("");setPrice("");setLink("");setImage("");setKind("product");setFileKey(k=>k+1);
  }
  async function change(action:()=>Promise<void>,success:string){
    if(lock.current||!items.isSuccess||items.isFetching)return;
    lock.current=true;setBusy(true);setNotice("");setFailure(false);
    try{
      await action();
      if(!mounted.current)return;
      const refreshed=await items.refetch();
      if(refreshed.isError)throw new Error("The current listings could not be confirmed. Refresh before retrying.");
      if(mounted.current)setNotice(success);
    }catch(error){
      if(mounted.current){setFailure(true);setNotice(error instanceof Error?error.message:"Could not confirm the store update. Refresh before retrying.");}
    }finally{lock.current=false;if(mounted.current)setBusy(false);}
  }
  function save(publish:boolean){
    const amount=Number(price||0),problem=validStoreItem(title,link,amount);
    if(problem|| (image.trim()&&!safeExternalUrl(image.trim()))){
      setFailure(true);setNotice(problem??"Enter a public HTTPS image URL.");return;
    }
    if(editing&&!items.data?.some(row=>row.id===editing))return;
    void change(async()=>{
      let imageUrl=image.trim()||null;
      if(photo){
        if(photo.size>5*1024*1024||!["image/jpeg","image/png","image/webp"].includes(photo.type))throw new Error("Choose a JPG, PNG or WebP image up to 5 MB.");
        const extension=photo.type==="image/png"?"png":photo.type==="image/webp"?"webp":"jpg";
        const path=owner+"/"+crypto.randomUUID()+"."+extension;
        const uploaded=await supabase.storage.from("trainer-store-images").upload(path,photo,{contentType:photo.type});
        if(uploaded.error)throw new Error("Product photo upload did not complete.");
        imageUrl=supabase.storage.from("trainer-store-images").getPublicUrl(path).data.publicUrl;
      }
      if(!mounted.current)return;
      const record={title:title.trim(),description:description.trim(),price_cents:Math.round(amount*100),external_url:link.trim(),image_url:imageUrl,item_type:kind};
      const result=editing?await supabase.from("trainer_store_items").update(record).eq("id",editing).eq("trainer_id",owner).select("id").single():await supabase.from("trainer_store_items").insert({...record,trainer_id:owner,published:publish}).select("id").single();
      if(result.error||!result.data)throw new Error("Listing save could not be confirmed. Refresh before retrying.");
      if(mounted.current)reset();
    },editing?"Listing changes saved.":publish?"Listing published.":"Draft listing saved.");
  }
  return <section className="card space-y-3 p-6" aria-label="Manage your Trybe Store">
    <h2 className="text-xl font-bold">Your Trybe Store</h2>
    <p className="text-sm text-muted-foreground">Your affiliate and independent store earnings are 100% yours. Tryumph does not process these sales. External listings are not an endorsement by Tryumph.</p>
    {items.isPending&&<p role="status">Loading your listings…</p>}
    {items.isError&&<p role="alert">Store listings unavailable. <button type="button" className="underline" disabled={busy||items.isFetching} onClick={()=>void items.refetch()}>Retry listings</button></p>}
    {items.isSuccess&&<>
      <form className="space-y-3" aria-busy={busy} onSubmit={e=>{e.preventDefault();save(true);}}>
        <fieldset disabled={busy||items.isFetching} className="space-y-3">
          <label className="block">Listing type<select className="field" value={kind} onChange={e=>setKind(e.target.value as StoreItem["item_type"])}><option value="product">Product</option><option value="affiliate">Affiliate link</option><option value="external_store">Independent store / Shopify</option></select></label>
          {kind==="affiliate"&&<p className="text-sm">Store visitors will see that you may earn a commission on purchases through this link.</p>}
          <label className="block">Product name<input className="field" required maxLength={160} value={title} onChange={e=>setTitle(e.target.value)}/></label>
          <label className="block">Description<textarea className="field" value={description} onChange={e=>setDescription(e.target.value)}/></label>
          <label className="block">Price in dollars (optional)<input className="field" type="number" min="0" step="0.01" value={price} onChange={e=>setPrice(e.target.value)}/></label>
          <label className="block">External purchase link<input className="field" required type="url" value={link} onChange={e=>setLink(e.target.value)}/></label>
          <label className="block">Image URL (optional)<input className="field" type="url" value={image} onChange={e=>setImage(e.target.value)}/></label>
          <label className="block">Upload product photo (optional)<input key={fileKey} className="field" type="file" accept="image/jpeg,image/png,image/webp" onChange={e=>setPhoto(e.target.files?.[0]??null)}/></label>
          <div className="flex flex-wrap gap-2">
            <button className="btn btn-primary" type="submit">{busy?"Saving…":editing?"Save changes":"Publish listing"}</button>
            {!editing&&<button className="btn btn-outline" type="button" onClick={()=>save(false)}>Save draft</button>}
            {editing&&<button className="btn btn-ghost" type="button" onClick={reset}>Cancel edit</button>}
          </div>
        </fieldset>
      </form>
      {!items.data.length&&<p>No store listings yet.</p>}
      <ul className="space-y-2">{items.data.map(item=><li key={item.id} className="flex flex-wrap items-center gap-3 rounded-lg border p-3">
        {item.image_url&&safeExternalUrl(item.image_url)&&<img src={item.image_url} alt="" loading="lazy" referrerPolicy="no-referrer" className="h-14 w-14 object-cover"/>}
        <span className="min-w-0 flex-1 break-words"><strong>{item.title}</strong><span className="block text-xs">{(item.price_cents/100).toLocaleString("en-US",{style:"currency",currency:"USD"})} · {item.item_type} · {item.moderation_held?"Held for safety review":item.published?"Published":"Draft"}</span></span>
        {safeExternalUrl(item.external_url)?<a href={item.external_url} target="_blank" rel="noopener noreferrer" className="text-primary underline">View seller</a>:<span className="text-xs">Invalid seller link</span>}
        <button type="button" disabled={busy||items.isFetching} onClick={()=>{setEditing(item.id);setTitle(item.title);setDescription(item.description);setPrice(String(item.price_cents/100));setLink(item.external_url);setImage(item.image_url??"");setKind(item.item_type);setPhoto(null);setFileKey(k=>k+1);}}>Edit</button>
        <button type="button" disabled={busy||items.isFetching||item.moderation_held||(!item.published&&!safeExternalUrl(item.external_url))} onClick={()=>void change(async()=>{
          const result=await supabase.from("trainer_store_items").update({published:!item.published}).eq("id",item.id).eq("trainer_id",owner).select("id").single();
          if(result.error||!result.data)throw new Error("Listing visibility could not be confirmed.");
        },item.published?"Listing unpublished.":"Listing published.")}>{item.published?"Unpublish":"Publish"}</button>
        <button type="button" disabled={busy||items.isFetching||item.moderation_held} className="text-destructive" onClick={()=>{if(window.confirm("Remove this store listing? This does not affect any external purchase."))void change(async()=>{
          const result=await supabase.from("trainer_store_items").delete().eq("id",item.id).eq("trainer_id",owner).select("id").single();
          if(result.error||!result.data)throw new Error("Listing removal could not be confirmed.");
          if(mounted.current&&editing===item.id)reset();
        },"Listing removed.");}}>Remove</button>
      </li>)}</ul>
    </>}
    {notice&&<p role={failure?"alert":"status"}>{notice}</p>}
  </section>;
}

export function LegacyTrainerProgramManager() {
  const [me, setMe] = useState<string | null>(null),
    [programs, setPrograms] = useState<Program[]>([]),
    [videos, setVideos] = useState<{ id: string; title: string }[]>([]);
  const [title, setTitle] = useState(""),
    [selected, setSelected] = useState(""),
    [chosen, setChosen] = useState<string[]>([]);
  const [ordered, setOrdered] = useState<
    { video_id: string; position: number }[]
  >([]);
  const load = async (id: string) => {
    const [p, v] = await Promise.all([
      supabase
        .from("trainer_programs")
        .select("*")
        .eq("trainer_id", id)
        .eq("builder_version", 1),
      supabase
        .from("trainer_videos")
        .select("id,title")
        .eq("user_id", id)
        .eq("review_status", "approved"),
    ]);
    setPrograms((p.data ?? []) as Program[]);
    setVideos(v.data ?? []);
  };
  useEffect(() => {
    void supabase.auth.getUser().then(({ data }) => {
      const id = data.user?.id ?? null;
      setMe(id);
      if (id) void load(id);
    });
  }, []);
  const loadOrder = async (id: string) => {
    const { data, error } = await supabase
      .from("trainer_program_workouts")
      .select("video_id,position")
      .eq("program_id", id)
      .order("position");
    if (error) toast.error(error.message);
    else setOrdered(data ?? []);
  };
  const create = async () => {
    if (!me || !title.trim()) return;
    const { error } = await supabase.from("trainer_programs").insert({
      trainer_id: me,
      title: title.trim(),
      description: "",
      published: false,
    });
    if (error) toast.error(error.message);
    else {
      setTitle("");
      void load(me);
    }
  };
  const add = async () => {
    if (!selected) return;
    const ids = [...new Set([...ordered.map((x) => x.video_id), ...chosen])];
    const result = await supabase.rpc("save_program_workouts", {
      p_program_id: selected,
      p_video_ids: ids,
    });
    if (result.error) toast.error(result.error.message);
    else {
      setChosen([]);
      void loadOrder(selected);
    }
  };
  const removeWorkout = async (id: string) => {
    const result = await supabase.rpc("save_program_workouts", {
      p_program_id: selected,
      p_video_ids: ordered
        .filter((x) => x.video_id !== id)
        .map((x) => x.video_id),
    });
    if (result.error) toast.error(result.error.message);
    else void loadOrder(selected);
  };
  const move = async (index: number, delta: number) => {
    if (!selected) return;
    const next = [...ordered];
    const other = index + delta;
    if (other < 0 || other >= next.length) return;
    [next[index], next[other]] = [next[other]!, next[index]!];
    const { error } = await supabase.rpc("reorder_program_workouts", {
      p_program_id: selected,
      p_video_ids: next.map((x) => x.video_id),
    });
    if (error) toast.error(error.message);
    else void loadOrder(selected);
  };
  const publish = async (p: Program) => {
    const { error } = await supabase
      .from("trainer_programs")
      .update({ published: !p.published })
      .eq("id", p.id)
      .eq("trainer_id", me!);
    if (error) toast.error(error.message);
    else if (me) void load(me);
  };
  return (
    <section className="card space-y-3 p-6">
      <h2 className="text-xl font-bold">Ordered workout programs</h2>
      <p className="text-sm text-muted-foreground">
        Build a program from your approved videos. Workouts are added in the
        order you select them.
      </p>
      <div className="flex gap-2">
        <input
          className="field flex-1"
          value={title}
          onChange={(e) => setTitle(e.target.value)}
          placeholder="Program name"
        />
        <button className="btn btn-primary" onClick={() => void create()}>
          Create
        </button>
      </div>
      <select
        className="field"
        value={selected}
        onChange={(e) => {
          setSelected(e.target.value);
          setChosen([]);
          setOrdered([]);
          if (e.target.value) void loadOrder(e.target.value);
        }}
      >
        <option value="">Choose program</option>
        {programs.map((p) => (
          <option key={p.id} value={p.id}>
            {p.title}
          </option>
        ))}
      </select>
      {selected && (
        <>
          <div className="space-y-2">
            {videos.map((v) => (
              <label key={v.id} className="flex gap-2">
                <input
                  type="checkbox"
                  checked={chosen.includes(v.id)}
                  onChange={(e) =>
                    setChosen((old) =>
                      e.target.checked
                        ? [...old, v.id]
                        : old.filter((x) => x !== v.id),
                    )
                  }
                />
                {v.title}
              </label>
            ))}
          </div>
          <button className="btn btn-outline" onClick={() => void add()}>
            Add selected in order
          </button>
          <ol className="space-y-2">
            {ordered.map((row, index) => (
              <li
                key={row.video_id}
                className="flex items-center gap-2 rounded-md border p-2"
              >
                <button
                  className="btn btn-ghost"
                  onClick={() => void removeWorkout(row.video_id)}
                >
                  Remove
                </button>
                <span className="flex-1">
                  {index + 1}.{" "}
                  {videos.find((v) => v.id === row.video_id)?.title ??
                    "Workout"}
                </span>
                <button
                  disabled={index === 0}
                  className="btn btn-ghost"
                  onClick={() => void move(index, -1)}
                  aria-label="Move up"
                >
                  ↑
                </button>
                <button
                  disabled={index === ordered.length - 1}
                  className="btn btn-ghost"
                  onClick={() => void move(index, 1)}
                  aria-label="Move down"
                >
                  ↓
                </button>
              </li>
            ))}
          </ol>
        </>
      )}
      <ul>
        {programs.map((p) => (
          <li key={p.id} className="flex justify-between gap-3 py-2">
            <span>
              {p.title}
              <textarea
                className="field"
                aria-label={`Description for ${p.title}`}
                defaultValue={p.description}
                onBlur={(e) => {
                  void supabase
                    .from("trainer_programs")
                    .update({ description: e.target.value })
                    .eq("id", p.id)
                    .then((r) => {
                      if (r.error) toast.error(r.error.message);
                    });
                }}
              />{" "}
              · {p.published ? "Published" : "Draft"}
            </span>
            <button
              className="text-primary underline"
              onClick={() => void publish(p)}
            >
              {p.published ? "Unpublish" : "Publish"}
            </button>
          </li>
        ))}
      </ul>
    </section>
  );
}
