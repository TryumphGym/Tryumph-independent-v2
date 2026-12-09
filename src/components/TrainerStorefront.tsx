import { useState } from "react";
import { ReportContent } from "./ReportContent";
import { useQuery } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { EQUIPMENT } from "@/lib/data";
import { safeExternalUrl } from "@/lib/launch-features";

async function recordOutboundClick(itemId: string, trainerId: string) {
  // Attribution must never delay or prevent opening the independent seller.
  try {
    const { data } = await supabase.auth.getSession();
    if (!data.session || data.session.user.id === trainerId) return;
    await supabase.rpc("record_trainer_store_click", { p_item: itemId });
  } catch {
    // The outbound link remains usable when analytics is unavailable.
  }
}

const equipmentTitleTerms: Record<string, readonly string[]> = {
  Dumbbells: ["dumbbell","dumbbells"],
  Kettlebell: ["kettlebell","kettlebells"],
  "Resistance bands": ["resistance band","resistance bands"],
  "Mini loop bands": ["mini loop band","mini loop bands","mini band","mini bands"],
  "Yoga ball": ["yoga ball","exercise ball","stability ball"],
  "Yoga blocks": ["yoga block","yoga blocks"],
  Mat: ["exercise mat","workout mat","yoga mat","fitness mat","mat","mats"],
  Sliders: ["exercise slider","exercise sliders","gliding disc","gliding discs","core sliders"],
  "Step / sturdy chair": ["exercise step","aerobic step","step platform","sturdy chair"],
  "Pull-up bar": ["pull up bar","pullup bar"],
  "Jump rope": ["jump rope","jump ropes","skipping rope"],
  "Foam roller": ["foam roller","foam rollers"],
  "Medicine ball": ["medicine ball","medicine balls"],
};
function normalizeTitle(value:string){
  return " "+value.toLowerCase().replace(/[^a-z0-9]+/g," ").trim()+" ";
}
export function matchesStoreEquipment(title:string,equipment:string){
  return (equipmentTitleTerms[equipment]??[]).some(term=>normalizeTitle(title).includes(normalizeTitle(term)));
}
function knownEquipment(values:readonly string[]){
  return Array.from(new Set(values.filter(value=>value!=="No equipment"&&EQUIPMENT.some(known=>known===value))));
}

/** Display trainer-selected gear before playback, even when there is no shop. */
export function WorkoutEquipmentSummary({required,optional}:{required:readonly string[];optional:readonly string[]}){
  const clean=(values:readonly string[])=>Array.from(new Set(values.map(value=>value.trim()).filter(value=>value&&value!=="No equipment")));
  const requiredGear=clean(required);
  const optionalGear=clean(optional).filter(value=>!requiredGear.includes(value));
  return <div className="min-w-0 break-words text-xs text-muted-foreground">
    <p>Required equipment: {requiredGear.join(", ")||"No equipment"}</p>
    {optionalGear.length>0&&<p>Trainer-recommended optional equipment: {optionalGear.join(", ")}</p>}
  </div>;
}

/** Uses only the selected public workout's trainer-authored equipment fields.
 * No member preferences or health information are read or transmitted. */
export function WorkoutEquipmentStore({trainerId,required,optional}:{trainerId:string;required:readonly string[];optional:readonly string[]}){
  const [open,setOpen]=useState(false);
  const requiredGear=knownEquipment(required);
  const optionalGear=knownEquipment(optional).filter(gear=>!requiredGear.includes(gear));
  const gear=[...requiredGear,...optionalGear];
  if(!gear.length)return null;
  return <details className="card mb-6 p-4" onToggle={event=>setOpen(event.currentTarget.open)}>
    <summary className="cursor-pointer font-semibold">Equipment &amp; trainer store</summary>
    <div className="mt-3 space-y-2">
      <p>Required equipment: {requiredGear.join(", ")||"None specified from the supported equipment list"}</p>
      <p>Optional equipment: {optionalGear.join(", ")||"None specified from the supported equipment list"}</p>
      <p className="text-sm text-muted-foreground">Use equipment you already have. Shopping is optional. Your trainer’s workout equipment choices are shown above. Store matches are based on listing titles, not a verified endorsement, safety assessment, or a guarantee of suitability.</p>
      {open&&<TrainerStorefront key={trainerId+":"+gear.join(",")} trainerId={trainerId} equipmentOptions={gear}/>}
    </div>
  </details>;
}

/** Public, trainer-owned external links. Tryumph is not the merchant of record. */
export function TrainerStorefront({ trainerId, equipmentOptions }: { trainerId: string; equipmentOptions?: readonly string[] }) {
  const [equipment,setEquipment]=useState(equipmentOptions?.[0]??"");
  const activeEquipment=equipmentOptions?.includes(equipment)?equipment:"";
  const storefront = useQuery({
    queryKey: ["public-trainer-storefront", trainerId],
    retry: false,
    queryFn: async ({ signal }) => {
      const result = await supabase
        .from("trainer_store_items")
        .select(
          "id,title,description,price_cents,image_url,external_url,item_type",
        )
        .eq("trainer_id", trainerId)
        .eq("published", true)
        .order("created_at", { ascending: false })
        .abortSignal(signal);
      if (result.error) throw result.error;
      return result.data.filter((item) => safeExternalUrl(item.external_url));
    },
  });
  if (storefront.isPending) return <p role="status" className="my-6 text-sm text-muted-foreground">Loading trainer store…</p>;
  if (storefront.isError) return <section className="card my-6 p-5" aria-label="Trainer store"><p role="alert">Trainer store unavailable.</p><button type="button" className="btn btn-outline" onClick={()=>void storefront.refetch()} disabled={storefront.isFetching}>Retry store</button></section>;
  if (!storefront.data?.length && !equipmentOptions) return null;
  const listings=(storefront.data??[]).filter(item=>!activeEquipment||(item.item_type!=="external_store"&&matchesStoreEquipment(item.title,activeEquipment)));
  return (
    <section className="card my-6 p-5">
      <h2 className="text-xl font-bold">Trainer’s Trybe Store</h2>
      <p className="mb-4 text-sm text-muted-foreground">
        Purchases happen with the trainer or linked merchant. Prices are listed by the trainer and may change at the seller.
      </p>
      {equipmentOptions&&<label className="block text-sm">Find equipment in this trainer’s store<select className="field" value={activeEquipment} onChange={event=>setEquipment(event.currentTarget.value)}><option value="">All store listings</option>{equipmentOptions.map(gear=><option key={gear} value={gear}>{gear}</option>)}</select></label>}
      {equipmentOptions&&!listings.length&&<p role="status" className="text-sm">{activeEquipment?"No published listings match this equipment title.":"No published store listings are available."}</p>}
      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
        {listings.map((item) => (
          <article key={item.id} className="min-w-0 break-words rounded-lg border p-3 hover:border-primary space-y-2">
          <a
            href={item.external_url}
            target="_blank"
            rel="noopener noreferrer sponsored"
            onClick={() => void recordOutboundClick(item.id, trainerId)}
            onAuxClick={(event) => {
              if (event.button === 1)
                void recordOutboundClick(item.id, trainerId);
            }}
            className="block min-w-0 break-words"
          >
            {item.image_url && safeExternalUrl(item.image_url) && (
              <img
                src={item.image_url}
                alt=""
                loading="lazy"
                referrerPolicy="no-referrer"
                className="mb-2 aspect-video w-full rounded object-cover"
              />
            )}
            <strong>{item.title}</strong>
            <p className="text-sm text-muted-foreground">{item.description}</p>
            {item.item_type === "affiliate" && (
              <p className="mt-2 text-sm">
                Affiliate link. The trainer may earn a commission if you buy
                through this link.
              </p>
            )}
            <p className="mt-2 text-sm text-primary">
              {item.price_cents > 0
                ? `$${(item.price_cents / 100).toFixed(2)} · `
                : ""}
              Visit seller
            </p>
          </a>
          <ReportContent targetType="trainer" targetId={trainerId} trainerStoreListing={{id:item.id,title:item.title}} label="Report store listing"/>
          </article>
        ))}
      </div>
    </section>
  );
}
