import { useEffect, useState } from "react";
import type { FormEvent } from "react";
import { AdminQueueStatus } from "./AdminQueueStatus";
import {
  listLiveSponsorConfiguration,
  saveLiveSponsorConfiguration,
} from "@/lib/live-sponsor-admin.functions";

type Inventory = Awaited<ReturnType<typeof listLiveSponsorConfiguration>>;
type Campaign = Inventory["campaigns"][number];

export function AdminLiveSponsorCampaigns({ owner }: { owner: string }) {
  const [inventory, setInventory] = useState<Inventory>();
  const [selection, setSelection] = useState("");
  const [status, setStatus] = useState("");
  const [reload, setReload] = useState(0);
  const [saved, setSaved] = useState(false);
  useEffect(() => {
    let current = true;
    setInventory(undefined);
    setStatus("");
    listLiveSponsorConfiguration({ data: { owner } })
      .then((data) => {
        if (current) setInventory(data);
      })
      .catch(() => {
        if (current)
          setStatus(
            "Could not load sponsorship inventory. Founder access is required.",
          );
      });
    return () => {
      current = false;
    };
  }, [owner, reload]);
  const selected = inventory?.campaigns.find((row) => row.id === selection);
  return (
    <section
      aria-label="Live sponsorship campaigns"
      className="card space-y-4 p-5"
    >
      <h2 className="text-lg font-semibold">
        Live-class sponsorship campaigns
      </h2>
      <p className="text-sm text-muted-foreground">
        Reuse existing sponsorship creatives. Live placement has its own
        approval, eligibility, schedule and limits.
      </p>
      {saved && <p role="status">Live placement configuration saved.</p>}
      {inventory ? (
        <label className="block">
          <span className="block">Sponsor creative</span>
          <select
            className="input w-full"
            value={selection}
            onChange={(event) => { setSaved(false); setSelection(event.target.value); }}
          >
            <option value="">
              {inventory.campaigns.length
                ? "Choose an existing campaign"
                : "No sponsor creatives available"}
            </option>
            {inventory.campaigns.map((row) => (
              <option key={row.id} value={row.id}>
                {row.title}
              </option>
            ))}
          </select>
        </label>
      ) : <AdminQueueStatus
        state={status ? "error" : "loading"}
        label="live sponsorship inventory"
        retry={() => { setStatus(""); setReload((value) => value + 1); }}
      />}
      {selected && inventory && (
        <ConfigurationForm
          key={selected.id}
          owner={owner}
          campaign={selected}
          previous={inventory.configurations.find(
            (row) => row.campaign_id === selected.id,
          )}
          reload={() => { setSaved(true); setReload((value) => value + 1); }}
        />
      )}

    </section>
  );
}

function ConfigurationForm({
  owner,
  campaign,
  previous,
  reload,
}: {
  owner: string;
  campaign: Campaign;
  previous: Inventory["configurations"][number] | undefined;
  reload: () => void;
}) {
  const [scope, setScope] = useState(previous?.scope ?? "platform");
  const [busy, setBusy] = useState(false);
  const [status, setStatus] = useState("");
  async function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const fields = new FormData(event.currentTarget);
    const read = (name: string) => String(fields.get(name) ?? "").trim();
    const target = read("target");
    setBusy(true);
    setStatus("");
    try {
      if (
        scope !== "platform" &&
        scope !== "class" &&
        scope !== "trainer" &&
        scope !== "category"
      )
        throw new Error("Choose a campaign scope.");
      await saveLiveSponsorConfiguration({
        data: {
          owner,
          campaignId: campaign.id,
          creative: {
            title: campaign.title,
            creativeUrl: campaign.creative_url,
            destinationUrl: campaign.destination_url,
            creativeType: campaign.creative_type,
          },
          config: {
            enabled: fields.has("enabled"),
            creative_approved: fields.has("approved"),
            sponsor_eligible: fields.has("eligible"),
            starts_at: new Date(read("starts") + "Z").toISOString(),
            ends_at: new Date(read("ends") + "Z").toISOString(),
            scope,
            class_id: scope === "class" ? target : null,
            trainer_id: scope === "trainer" ? target : null,
            category: scope === "category" ? target : null,
            video_seconds:
              campaign.creative_type === "video"
                ? Number(read("duration"))
                : null,
            max_impressions: Number(read("limit")),
            viewer_daily_cap: Number(read("cap")),
          },
        },
      });
      reload();
    } catch (error) {
      setStatus(
        error instanceof Error ? error.message : "Could not save the campaign.",
      );
    } finally {
      setBusy(false);
    }
  }
  function utcValue(value?: string) {
    return value ? new Date(value).toISOString().slice(0, 16) : "";
  }
  return (
    <form className="space-y-4" onSubmit={(event) => void save(event)}>
      <p className="break-all text-sm">
        <a
          className="underline"
          href={campaign.creative_url}
          target="_blank"
          rel="noopener noreferrer"
        >
          Review creative
        </a>
        {" · "}
        <a
          className="underline"
          href={campaign.destination_url}
          target="_blank"
          rel="noopener noreferrer"
        >
          Review sponsor destination
        </a>
      </p>
      <fieldset disabled={busy} className="grid gap-3 sm:grid-cols-2">
        <label>
          Starts (UTC)
          <input
            className="input block w-full"
            name="starts"
            type="datetime-local"
            defaultValue={utcValue(previous?.starts_at)}
            required
          />
        </label>
        <label>
          Ends (UTC)
          <input
            className="input block w-full"
            name="ends"
            type="datetime-local"
            defaultValue={utcValue(previous?.ends_at)}
            required
          />
        </label>
        <label>
          Scope
          <select
            className="input block w-full"
            value={scope}
            onChange={(event) => setScope(event.target.value)}
          >
            <option value="platform">Platform-wide</option>
            <option value="class">Class</option>
            <option value="trainer">Trainer</option>
            <option value="category">Category</option>
          </select>
        </label>
        {scope !== "platform" && (
          <label key={scope}>
            {scope === "category"
              ? "Exact class category"
              : scope === "class"
                ? "Class ID"
                : "Trainer ID"}
            <input
              className="input block w-full"
              name="target"
              required
              maxLength={60}
              defaultValue={
                scope === "category"
                  ? (previous?.category ?? "")
                  : scope === "class"
                    ? (previous?.class_id ?? "")
                    : (previous?.trainer_id ?? "")
              }
            />
          </label>
        )}
        <label>
          Campaign impression limit
          <input
            className="input block w-full"
            name="limit"
            type="number"
            required
            min={1}
            max={1000000}
            defaultValue={previous?.max_impressions ?? 100}
          />
        </label>
        <label>
          Daily impressions per viewer
          <input
            className="input block w-full"
            name="cap"
            type="number"
            required
            min={1}
            max={10}
            defaultValue={previous?.viewer_daily_cap ?? 1}
          />
        </label>
        {campaign.creative_type === "video" && (
          <label>
            Reviewed video length in seconds
            <input
              className="input block w-full"
              name="duration"
              type="number"
              required
              min={1}
              max={15}
              defaultValue={previous?.video_seconds ?? undefined}
            />
          </label>
        )}
        <label className="flex items-start gap-2">
          <input
            name="approved"
            type="checkbox"
            defaultChecked={previous?.creative_approved}
          />{" "}
          Creative reviewed and approved
        </label>
        <label className="flex items-start gap-2">
          <input
            name="eligible"
            type="checkbox"
            defaultChecked={previous?.sponsor_eligible}
          />{" "}
          Sponsor eligible for live classes
        </label>
        <label className="flex items-start gap-2">
          <input
            name="enabled"
            type="checkbox"
            defaultChecked={previous?.enabled}
          />{" "}
          Allow the campaign when live delivery is authorized
        </label>
      </fieldset>
      <button className="btn" type="submit" disabled={busy}>
        {busy ? "Saving…" : "Save live placement"}
      </button>
      {busy && <p role="status">Saving live placement…</p>}
      {status && <p role="alert">{status}</p>}
    </form>
  );
}
