import { useQuery } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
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

/** Public, trainer-owned external links. Tryumph is not the merchant of record. */
export function TrainerStorefront({ trainerId }: { trainerId: string }) {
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
  if (!storefront.data?.length) return null;
  return (
    <section className="card my-6 p-5">
      <h2 className="text-xl font-bold">Trainer’s Trybe Store</h2>
      <p className="mb-4 text-sm text-muted-foreground">
        Purchases happen with the trainer or linked merchant.
      </p>
      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
        {storefront.data.map((item) => (
          <a
            key={item.id}
            href={item.external_url}
            target="_blank"
            rel="noopener noreferrer sponsored"
            onClick={() => void recordOutboundClick(item.id, trainerId)}
            onAuxClick={(event) => {
              if (event.button === 1)
                void recordOutboundClick(item.id, trainerId);
            }}
            className="rounded-lg border p-3 hover:border-primary"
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
        ))}
      </div>
    </section>
  );
}
