import { useEffect, useRef, useState } from "react";
import {
  listSponsorCampaigns,
  saveSponsorCampaign,
} from "@/lib/sponsor-admin.functions";
import { useQuery } from "@tanstack/react-query";
import { AdminQueueStatus } from "./AdminQueueStatus";

type Campaign = Awaited<ReturnType<typeof listSponsorCampaigns>>[number];

export function AdminSponsorCampaigns({ owner }: { owner: string }) {
  const [busy, setBusy] = useState(false);
  const [feedback, setFeedback] = useState<{ message: string; error: boolean }>();
  const lock = useRef(false);
  const mounted = useRef(true);
  const [title, setTitle] = useState("");
  const [creativeUrl, setCreativeUrl] = useState("");
  const [destinationUrl, setDestinationUrl] = useState("");
  const [creativeType, setCreativeType] = useState<"image" | "video">("image");
  useEffect(() => {
    mounted.current = true;
    return () => { mounted.current = false; };
  }, []);
  const campaigns = useQuery({
    queryKey: ["admin-sponsor-campaigns", owner], retry: false, gcTime: 0,
    queryFn: async () => {
      const rows = await listSponsorCampaigns({ data: { owner } });
      if (!Array.isArray(rows)) throw new Error("Campaigns unavailable");
      return rows;
    },
  });
  const state = campaigns.isFetching || campaigns.isPending ? "loading" : campaigns.isError ? "error" : "ready";
  async function save(campaign?: Campaign) {
    if (lock.current || !campaigns.isSuccess || campaigns.isFetching) return;
    if (campaign && campaign.creative_type !== "image" && campaign.creative_type !== "video") return;
    lock.current = true;
    setBusy(true);
    setFeedback(undefined);
    try {
      if (campaign) {
        await saveSponsorCampaign({ data: {
          owner,
          id: campaign.id,
          title: campaign.title,
          creativeUrl: campaign.creative_url,
          destinationUrl: campaign.destination_url,
          creativeType: campaign.creative_type,
          active: !campaign.active,
        } });
      } else {
        await saveSponsorCampaign({ data: { owner, title, creativeUrl, destinationUrl, creativeType, active: false } });
        if (mounted.current) {
          setTitle("");
          setCreativeUrl("");
          setDestinationUrl("");
        }
      }
      if (mounted.current) setFeedback({
        message: campaign ? "Campaign updated." : "Draft saved as inactive.",
        error: false,
      });
    } catch {
      if (mounted.current) setFeedback({
        message: "Could not confirm the campaign change. Check the refreshed list before retrying.",
        error: true,
      });
    } finally {
      if (mounted.current) {
        await campaigns.refetch();
        if (mounted.current) setBusy(false);
      }
      lock.current = false;
    }
  }
  return (
    <section aria-label="Water-break sponsor campaigns" className="card space-y-3 p-5">
      <h2 className="text-xl font-bold">Water-break sponsor campaigns</h2>
      <p className="text-sm text-muted-foreground">
        Direct-sold sponsor media plays during marked water breaks only.
        Reported impressions do not generate earnings; signed settlement events
        do.
      </p>
      {feedback && <p role={feedback.error ? "alert" : "status"}>{feedback.message}</p>}
      <AdminQueueStatus state={state} label="sponsor campaigns" retry={() => void campaigns.refetch()}>
        <form className="space-y-3" onSubmit={(event) => { event.preventDefault(); void save(); }}>
          <fieldset disabled={busy} className="min-w-0 space-y-3">
            <input
              className="field"
              aria-label="Sponsor name"
              required
              minLength={2}
              maxLength={120}
              placeholder="Sponsor name"
              value={title}
              onChange={(e) => setTitle(e.target.value)}
            />
            <input
              className="field"
              type="url"
              required
              pattern="https://.+"
              aria-label="Sponsor creative URL"
              placeholder="https://cdn.example.com/creative.mp4"
              value={creativeUrl}
              onChange={(e) => setCreativeUrl(e.target.value)}
            />
            <input
              className="field"
              type="url"
              required
              pattern="https://.+"
              aria-label="Sponsor destination URL"
              placeholder="https://sponsor.example.com/"
              value={destinationUrl}
              onChange={(e) => setDestinationUrl(e.target.value)}
            />
            <select
              aria-label="Creative type"
              className="field"
              value={creativeType}
              onChange={(e) => setCreativeType(e.target.value as "image" | "video")}
            >
              <option value="image">Image creative</option>
              <option value="video">Video creative</option>
            </select>
            <button
              className="btn btn-primary"
              type="submit"
              disabled={busy || title.trim().length < 2 || !creativeUrl || !destinationUrl}
            >
              Add sponsor campaign
            </button>
          </fieldset>
        </form>
        {campaigns.data?.length === 0 && <p>No sponsor campaigns yet.</p>}
        <ul className="space-y-2">
          {campaigns.data?.map((c) => (
            <li
              key={c.id}
              className="flex flex-wrap items-center gap-3 rounded border p-2 text-sm"
            >
              <span className="min-w-0 flex-1 [overflow-wrap:anywhere]">
                {c.title} · {c.creative_type} · {c.active ? "Active" : "Inactive"}
              </span>
              <button type="button" className="btn btn-outline"
                aria-label={`${c.active ? "Pause" : "Activate"} ${c.title}`}
                disabled={busy || (c.creative_type !== "image" && c.creative_type !== "video")}
                onClick={() => void save(c)}>
                {c.active ? "Pause" : "Activate"}
              </button>
            </li>
          ))}
        </ul>
      </AdminQueueStatus>
    </section>
  );
}
