import { useEffect, useRef, useState } from "react";
import {useQuery} from "@tanstack/react-query";
import {useUserId} from "@/lib/community";
import { supabase } from "@/integrations/supabase/client";
import {
  safeExternalUrl,
  validStoreItem,
  type StoreItem,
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
  const owner = useUserId();
  return owner ? <LegacyProgramsForOwner key={owner} owner={owner} /> :
    <p role="status">Sign in as a trainer to manage existing programs.</p>;
}

function LegacyProgramsForOwner({ owner }: { owner: string }) {
  const [title, setTitle] = useState("");
  const [selected, setSelected] = useState("");
  const [chosen, setChosen] = useState<string[]>([]);
  const [busy, setBusy] = useState(false);
  const [feedback, setFeedback] = useState<{ text: string; error: boolean }>();
  const lock = useRef(false);
  const mounted = useRef(true);
  useEffect(() => {
    mounted.current = true;
    return () => { mounted.current = false; };
  }, []);

  const catalog = useQuery({
    queryKey: ["owned-legacy-programs", owner],
    gcTime: 0,
    retry: false,
    queryFn: async ({ signal }) => {
      const [programs, videos] = await Promise.all([
        supabase.from("trainer_programs").select("id,title,description,published")
          .eq("trainer_id", owner).eq("builder_version", 1).order("title").abortSignal(signal),
        supabase.from("trainer_videos").select("id,title").eq("user_id", owner)
          .eq("review_status", "approved").order("title").abortSignal(signal),
      ]);
      if (programs.error || videos.error) throw new Error("Could not load programs");
      return { programs: programs.data, videos: videos.data };
    },
  });
  const current = catalog.isSuccess ? catalog.data.programs.find((entry) => entry.id === selected) : undefined;
  const workouts = useQuery({
    queryKey: ["owned-legacy-program-order", owner, current?.id],
    enabled: !!current,
    gcTime: 0,
    retry: false,
    queryFn: async ({ signal }) => {
      if (!current) throw new Error("Select a program first");
      const result = await supabase.from("trainer_program_workouts").select("video_id,position")
        .eq("program_id", current.id).order("position").abortSignal(signal);
      if (result.error) throw result.error;
      return result.data;
    },
  });

  async function mutate(
    operation: () => Promise<void>, success: string, refresh: () => Promise<unknown>,
  ) {
    if (lock.current || !catalog.isSuccess) return;
    lock.current = true;
    setBusy(true);
    setFeedback(undefined);
    try {
      const { data, error } = await supabase.auth.getUser();
      if (error || data.user?.id !== owner || !mounted.current) throw new Error("Account changed");
      await operation();
      await refresh();
      if (mounted.current) setFeedback({ text: success, error: false });
    } catch {
      if (mounted.current) setFeedback({ text: "Could not confirm the program change. Check the latest program details and try again.", error: true });
    } finally {
      lock.current = false;
      if (mounted.current) setBusy(false);
    }
  }
  const order = workouts.isSuccess ? workouts.data : [];
  const used = new Set(order.map((row) => row.video_id));
  const available = catalog.isSuccess ? catalog.data.videos.filter((video) => !used.has(video.id)) : [];
  function saveOrder(ids: string[], reorder = false) {
    if (!current || !workouts.isSuccess || workouts.isFetching) return;
    const programId = current.id;
    void mutate(async () => {
      const result = await supabase.rpc(reorder ? "reorder_program_workouts" : "save_program_workouts",
        { p_program_id: programId, p_video_ids: ids });
      if (result.error) throw result.error;
      if (mounted.current) setChosen([]);
    }, "Program workouts updated.", workouts.refetch);
  }
  function move(index: number, direction: number) {
    const next = order.map((row) => row.video_id);
    const other = index + direction;
    if (other < 0 || other >= next.length) return;
    [next[index], next[other]] = [next[other]!, next[index]!];
    saveOrder(next, true);
  }
  function updateDetails(values: { description?: string; published?: boolean }, success: string) {
    if (!current) return;
    const programId = current.id;
    void mutate(async () => {
      const result = await supabase.from("trainer_programs").update(values).eq("trainer_id", owner)
        .eq("builder_version", 1).eq("id", programId).select("id").single();
      if (result.error || result.data?.id !== programId) throw new Error("Program unavailable");
    }, success, catalog.refetch);
  }

  return (
    <section className="card min-w-0 space-y-4 p-4 sm:p-6" aria-label="Ordered workout programs">
      <h2 className="text-xl font-bold">Ordered workout programs</h2>
      {catalog.isPending && <p role="status">Loading your workout programs…</p>}
      {catalog.isError && <div role="alert" className="space-y-2">
        <p>Could not load your workout programs.</p>
        <button type="button" className="btn btn-outline" disabled={catalog.isFetching}
          onClick={() => void catalog.refetch()}>Retry workout programs</button>
      </div>}
      {feedback && <p role={feedback.error ? "alert" : "status"}>{feedback.text}</p>}
      {catalog.isSuccess && <>
        <form className="flex flex-wrap items-end gap-2" onSubmit={(event) => {
          event.preventDefault();
          if (!title.trim()) return;
          void mutate(async () => {
            const result = await supabase.from("trainer_programs").insert({
              trainer_id: owner, title: title.trim(), description: "", published: false,
            }).select("id").single();
            if (result.error || !result.data?.id) throw new Error("Program unavailable");
            if (mounted.current) {
              setTitle("");
              setSelected(result.data.id);
              setChosen([]);
            }
          }, "Workout program created.", catalog.refetch);
        }}>
          <label className="min-w-0 grow">Program name
            <input className="field" value={title} onChange={(event) => setTitle(event.target.value)} required />
          </label>
          <button type="submit" className="btn btn-primary" disabled={busy || !title.trim()}>Create draft</button>
        </form>
        {!catalog.data.programs.length ? <p>No ordered workout programs yet.</p> :
          <label className="block">Choose program
            <select className="field" value={current?.id ?? ""} disabled={busy} onChange={(event) => {
              setSelected(event.target.value);
              setChosen([]);
              setFeedback(undefined);
            }}>
              <option value="">Select a program</option>
              {catalog.data.programs.map((program) => <option key={program.id} value={program.id}>{program.title}</option>)}
            </select>
          </label>}
        {current && <>
          <form key={`${current.id}:${current.description}`} className="space-y-2" onSubmit={(event) => {
            event.preventDefault();
            const description = String(new FormData(event.currentTarget).get("description") ?? "");
            if (description !== current.description) updateDetails({ description }, "Program description saved.");
          }}>
            <label className="block">Description
              <textarea className="field" name="description" defaultValue={current.description} />
            </label>
            <div className="flex flex-wrap items-center gap-2">
              <button type="submit" className="btn btn-outline" disabled={busy}>Save description</button>
              <button type="button" className="btn btn-outline" disabled={busy}
                onClick={() => updateDetails({ published: !current.published }, current.published ? "Program unpublished." : "Program published.")}>
                {current.published ? "Unpublish" : "Publish"}
              </button>
              <p>{current.published ? "Published" : "Draft"}</p>
            </div>
          </form>
          {workouts.isPending && <p role="status">Loading the program workout order…</p>}
          {workouts.isError && <div role="alert" className="space-y-2">
            <p>Could not load the workout order. Workout changes are paused.</p>
            <button type="button" className="btn btn-outline" disabled={workouts.isFetching}
              onClick={() => void workouts.refetch()}>Retry workout order</button>
          </div>}
          {workouts.isSuccess && <fieldset className="min-w-0 space-y-3" disabled={busy || workouts.isFetching}>
            <legend className="font-semibold">Program workouts</legend>
            {order.length === 0 && <p>No workouts have been added.</p>}
            <ol className="space-y-2">
              {order.map((row, index) => {
                const name = catalog.data.videos.find((video) => video.id === row.video_id)?.title ?? "Unavailable workout";
                return <li key={row.video_id} className="flex min-w-0 flex-wrap items-center gap-2 rounded-md border p-2">
                  <span className="min-w-0 grow break-words">{index + 1}. {name}</span>
                  <button type="button" className="btn btn-ghost" aria-label={`Move ${name} up`}
                    disabled={index === 0} onClick={() => move(index, -1)}>↑</button>
                  <button type="button" className="btn btn-ghost" aria-label={`Move ${name} down`}
                    disabled={index === order.length - 1} onClick={() => move(index, 1)}>↓</button>
                  <button type="button" className="btn btn-ghost" aria-label={`Remove ${name}`}
                    onClick={() => saveOrder(order.filter((item) => item.video_id !== row.video_id).map((item) => item.video_id))}>Remove</button>
                </li>;
              })}
            </ol>
            {available.length ? <details className="rounded-lg border p-3">
              <summary className="cursor-pointer font-semibold">Add approved workouts</summary>
              <div className="mt-2 space-y-2">
                {available.map((video) => <label key={video.id} className="flex min-w-0 gap-2">
                  <input type="checkbox" checked={chosen.includes(video.id)}
                    onChange={(event) => setChosen(event.target.checked
                      ? [...chosen, video.id] : chosen.filter((id) => id !== video.id))} />
                  <span className="min-w-0 break-words">{video.title}</span>
                </label>)}
                <button type="button" className="btn btn-outline" disabled={!chosen.length}
                  onClick={() => saveOrder([...used, ...chosen.filter((id) => available.some((video) => video.id === id))])}>
                  Add selected workouts
                </button>
              </div>
            </details> : <p>No additional approved workouts are available.</p>}
          </fieldset>}
        </>}
      </>}
    </section>
  );
}
