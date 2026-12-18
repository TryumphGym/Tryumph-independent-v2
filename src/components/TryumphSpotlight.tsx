import { canManageSpotlightPackages, reviewSpotlightDraft, updateSpotlightTestPackage } from "@/lib/spotlight-placement.functions";
import { SpotlightCampaignDelivery } from "./SpotlightPlacement";
import { useEffect, useRef, useState } from "react";
import { supabase } from "@/integrations/supabase/client";
import { useUserId } from "@/lib/community";
import { DISCOVERY } from "@/lib/discovery";
import type { Tables } from "@/integrations/supabase/types";
import { toast } from "sonner";
export function TryumphSpotlight() {
  const me=useUserId();
  return me?<SpotlightForOwner key={me} me={me}/>:null;
}
function SpotlightForOwner({me}:{me:string}) {
  const [packages, setPackages] = useState<Tables<"spotlight_packages">[]>([]),
    [campaigns, setCampaigns] = useState<Tables<"spotlight_campaigns">[]>([]),
    [error, setError] = useState(""),
    [tags, setTags] = useState<string[]>([]),
    [busy, setBusy] = useState(false),
    [selected, setSelected] = useState(""),
    [targets, setTargets] = useState<
      { id: string; type: string; title: string }[]
    >([]);
  const [loading,setLoading]=useState(true);
  const [reportId, setReportId] = useState("");
  const [draftFeedback, setDraftFeedback] = useState<{ message: string; error: boolean }>();
  const [staleDraft, setStaleDraft] = useState(false);
  const [reloadKey,setReloadKey]=useState(0);
  const lock=useRef(false);
  const load = async () => {
    if (!me) return;
    setLoading(true);
    setError("");
    try {
    const [p, c, programs, lives,workouts] = await Promise.all([
      supabase.from("spotlight_packages").select("*").order("days"),
      supabase
        .from("spotlight_campaigns")
        .select("*")
        .eq("trainer_id", me)
        .order("created_at", { ascending: false }),
      supabase
        .from("discoverable_programs")
        .select("id,title")
        .eq("trainer_id", me),
      supabase
        .from("live_sessions")
        .select("id,title")
        .eq("trainer_id", me)
        .eq("status", "scheduled")
        .eq("session_type", "scheduled")
        .gt("starts_at", new Date().toISOString()),
      supabase.from("public_workout_catalog").select("id,title").eq("user_id",me),
    ]);
    if (p.error || c.error || programs.error || lives.error || workouts.error) throw new Error("Spotlight planning unavailable");
    setTargets([
      { id: me, type: "profile", title: "My trainer profile" },
      ...(programs.data ?? []).flatMap(p=>p.id&&p.title?[{id:p.id,title:p.title,type:"program"}]:[]),
      ...(workouts.data ?? []).flatMap(p=>p.id&&p.title?[{id:p.id,title:p.title,type:"workout"}]:[]),
      ...(lives.data ?? []).map((p) => ({ ...p, type: "live" })),
    ]);
    setPackages(p.data ?? []);
    setCampaigns(c.data ?? []);
    if (selected) {
      const latest = c.data?.find((campaign) => campaign.id === selected && campaign.status === "draft");
      if (!latest) setSelected("");
      setTags(latest?.tags ?? []);
    }
    setReloadKey(v=>v+1);
    setStaleDraft(false);
    } catch {
      setError("Spotlight planning unavailable");
    } finally {
      setLoading(false);
    }
  };
  useEffect(() => {
    void load(); // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [me]);
  const current = campaigns.find((c) => c.id === selected);
  const reportingCampaign = campaigns.find((c) => c.id === reportId);
  const canSave = !busy && !loading && !error && !staleDraft && packages.length > 0;
  function draftFailure(failure: unknown, message = "Could not save the draft. Check eligibility and try again.") {
    if (failure && typeof failure === "object" && "code" in failure && failure.code === "40001") {
      setStaleDraft(true);
      setDraftFeedback({ message: "This draft changed. Reload campaigns to review the latest version before editing or cancelling it.", error: true });
    } else {
      setDraftFeedback({ message, error: true });
    }
  }
  async function cancelDraft() {
    if (!current || lock.current || busy || loading || error || staleDraft ||
      !window.confirm("Cancel this draft? No payment or placement exists.")) return;
    lock.current = true;
    setBusy(true);
    setDraftFeedback(undefined);
    try {
      const result = await supabase.rpc("save_spotlight_draft_for_account", {
        p_owner: me, p_type: current.target_type, p_target: current.target_id,
        p_package: current.package_id, p_budget: current.budget_cents,
        p_tags: current.tags, p_id: current.id, p_cancel: true, p_updated_at: current.updated_at,
      });
      if (result.error) throw result.error;
      setSelected("");
      setTags([]);
      await load();
      setDraftFeedback({ message: "Draft cancelled. No payment was made.", error: false });
    } catch (failure) {
      draftFailure(failure, "Could not cancel the draft. Reload campaigns and try again.");
    } finally {
      lock.current = false;
      setBusy(false);
    }
  }
  const unavailableTarget = !!current && !targets.some(t=>t.id===current.target_id&&t.type===current.target_type);
  const unavailablePackage = !!current && !packages.some(p=>p.id===current.package_id);
  return (
    <section className="space-y-4">
      <h2 className="text-2xl font-bold">Tryumph Spotlight</h2>
      <p className="card p-5" role="status">
        Drafts help plan campaigns. Directory delivery requires separate founder scheduling and site activation. Paid campaigns remain unavailable.
      </p>
      <p>
        Future placements must be clearly labeled Sponsored and use public content context, never private member attributes. Organic discovery remains
        available. There are no guaranteed views, followers or sales. Existing
        community ad-frequency and workout water-break rules remain unchanged.
      </p>
      {loading&&<p role="status">Loading campaign drafts…</p>}
      {error && <p role="alert">{error} <button type="button" className="underline" onClick={()=>void load()}>Retry</button></p>}
      {draftFeedback && <p role={draftFeedback.error ? "alert" : "status"}>{draftFeedback.message}</p>}
      {staleDraft && <button type="button" className="btn btn-outline" disabled={loading}
        onClick={() => { setDraftFeedback(undefined); void load(); }}>Reload campaigns</button>}
      <details className="card min-w-0 p-4">
        <summary className="cursor-pointer font-semibold">Test package prices</summary>
        <div className="mt-2 grid gap-2 sm:grid-cols-2">
        {packages.map((p) => (
          <div key={p.id} className="card p-4">
            {p.days} days · ${(p.price_cents / 100).toFixed(2)}
            <p className="text-xs">Configurable test price · not for sale</p>
          </div>
        ))}
        </div>
      </details>
      {!loading&&!error&&!campaigns.some(c=>c.status==="draft")&&<p>No campaign drafts yet. Create one below without making a payment.</p>}
      {!loading&&!error&&packages.length===0&&<p role="status">No test packages are configured. Draft creation is unavailable.</p>}
      {(unavailableTarget||unavailablePackage)&&<p role="status">This draft has unavailable content or a package. Choose an eligible replacement before saving, or cancel the draft.</p>}
      <label>
        Campaign draft
        <select
          className="field"
          value={selected}
          disabled={busy || loading || !!error || staleDraft}
          onChange={(e) => {
            setDraftFeedback(undefined);
            setSelected(e.target.value);
            setTags(campaigns.find((c) => c.id === e.target.value)?.tags ?? []);
          }}
        >
          <option value="">New draft</option>
          {campaigns
            .filter((c) => c.status === "draft")
            .map((c) => (
              <option key={c.id} value={c.id}>
                {targets.find((t) => t.id === c.target_id)?.title ??
                  "Unavailable content"}{" "}
                · draft
              </option>
            ))}
        </select>
      </label>
      <form
        key={`${selected}:${reloadKey}`}
        onSubmit={async (e) => {
          e.preventDefault();
          if (lock.current || !canSave || (selected && !current)) return;
          lock.current=true;
          setDraftFeedback(undefined);
          const f = new FormData(e.currentTarget);
          setBusy(true);
          try {
            const [type, target] = String(f.get("target")??"").split(":");
            if (!targets.some(t=>t.type===type&&t.id===target)||!packages.some(p=>p.id===f.get("package"))) throw new Error("Choose eligible content and a test package");
            const r = await supabase.rpc("save_spotlight_draft_for_account", {
              p_owner:me,
              p_type: type!,
              p_target: target!,
              p_package: String(f.get("package")),
              p_budget: Math.round(Number(f.get("budget")) * 100),
              p_tags: tags,
              ...(current ? { p_id: current.id, p_updated_at: current.updated_at } : {}),
              p_cancel: false,
            });
            if (r.error) throw r.error;
            await load();
            setSelected("");
            setTags([]);
            setDraftFeedback({ message: "Campaign draft saved. No payment or placement was created.", error: false });
          } catch (failure) {
            draftFailure(failure);
          } finally {
            lock.current=false;
            setBusy(false);
          }
        }}
        className="card p-5 space-y-3"
      >
        <fieldset disabled={!canSave} className="grid min-w-0 gap-3">
          <label>
            Promote
            <select
              name="target"
              className="field"
              defaultValue={
                current
                  ? unavailableTarget ? "" : `${current.target_type}:${current.target_id}`
                  : `profile:${me}`
              }
              required
            >
              {unavailableTarget&&<option value="" disabled>Choose replacement content</option>}
              {targets.map((t) => (
                <option key={`${t.type}:${t.id}`} value={`${t.type}:${t.id}`}>
                  {t.type} · {t.title}
                </option>
              ))}
            </select>
          </label>
          <label>
            Test package
            <select
              name="package"
              className="field"
              defaultValue={unavailablePackage?"":current?.package_id}
              required
            >
              {unavailablePackage&&<option value="" disabled>Choose replacement package</option>}
              {packages.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.days} days — ${(p.price_cents / 100).toFixed(2)}
                </option>
              ))}
            </select>
          </label>
          <label>
            Maximum draft budget (USD)
            <input
              name="budget"
              className="field"
              type="number"
              min="0.50"
              step="0.01"
              max="10000"
              defaultValue={(current?.budget_cents ?? 500) / 100}
              required
            />
          </label>
          <fieldset>
            <legend>Fitness-goal context</legend>
            {DISCOVERY.goal.map(([id, label]) => (
              <label className="flex gap-2" key={id}>
                <input
                  type="checkbox"
                  checked={tags.includes(id)}
                  onChange={(e) =>
                    setTags((v) =>
                      e.target.checked ? [...v, id] : v.filter((x) => x !== id),
                    )
                  }
                />
                {label}
              </label>
            ))}
            <p className="text-xs">
              General fitness context only; no member diagnoses or sensitive
              health audiences.
            </p>
          </fieldset>
          {current && <div className="space-y-2"><p className="text-sm">Review: {current.admin_eligible?"Marked eligible for future review":"Not approved for fulfillment"}</p>{current.admin_note&&<p className="text-sm break-words">{current.admin_note}</p>}</div>}
          <button className="btn btn-primary">Save draft — no charge</button>
        </fieldset>
      </form>
      {current && <button type="button" className="btn btn-outline"
        disabled={busy || loading || !!error || staleDraft} onClick={() => void cancelDraft()}>
        Cancel selected draft
      </button>}
      <h3 className="text-xl font-bold">Campaign performance</h3>
      {!loading && !error && campaigns.length === 0 && <p>No campaigns to report yet.</p>}
      {!loading && !error && campaigns.length > 0 && (
        <label className="block">Campaign delivery history
          <select className="field" value={reportId} onChange={(event) => setReportId(event.target.value)}>
            <option value="">Select a campaign</option>
            {campaigns.map((campaign) => <option key={campaign.id} value={campaign.id}>
              {targets.find((target) => target.id === campaign.target_id && target.type === campaign.target_type)?.title ?? "Historical target unavailable"} · {campaign.status}
            </option>)}
          </select>
        </label>
      )}
      {!loading && !error && reportingCampaign && <SpotlightCampaignDelivery key={reportingCampaign.id} owner={me}
        campaignId={reportingCampaign.id} reviewedAt={reportingCampaign.updated_at} />}
    </section>
  );
}
export function SpotlightAdmin() {
  const owner = useUserId();
  return owner ? <SpotlightAdminForAccount key={owner} owner={owner} /> : null;
}

function SpotlightAdminForAccount({ owner }: { owner: string }) {
  const [canManage, setCanManage] = useState(false);
  const [placementCampaign, setPlacementCampaign] = useState<string>();
  const [items, setItems] = useState<Tables<"spotlight_packages">[]>([]),
    [campaigns, setCampaigns] = useState<Tables<"spotlight_campaigns">[]>([]),
    [error, setError] = useState(""),
    [busy, setBusy] = useState(false);
  const [loading, setLoading] = useState(true);
  const lock = useRef(false);
  const load = async () => {
    setLoading(true);
    setError("");
    try {
      const [p, c, manager] = await Promise.all([
        supabase.from("spotlight_packages").select("*").order("days"),
        supabase
          .from("spotlight_campaigns")
          .select("*")
          .eq("status", "draft")
          .order("created_at", { ascending: false })
          .limit(100),
        canManageSpotlightPackages({ data: { owner } }),
      ]);
      if (p.error || c.error) throw new Error("Spotlight administration unavailable");
      setCanManage(manager);
      setItems(p.data ?? []);
      setCampaigns((c.data ?? []).filter(campaign => campaign.status === "draft"));
    } catch {
      setCanManage(false);
      setItems([]);
      setCampaigns([]);
      setError("Spotlight administration unavailable");
    } finally {
      setLoading(false);
    }
  };
  useEffect(() => {
    void load();
  }, []);
  return (
    <section className="card space-y-4 p-5">
      <h2 className="text-2xl font-bold">Spotlight test pricing & inventory</h2>
      <p>
        Test package settings are for planning. Directory placement schedules require separate site activation. Paid campaigns remain unavailable.
      </p>
      {loading && <p role="status">Loading Spotlight administration…</p>}
      {error && <p role="alert">{error} <button type="button" className="underline" disabled={busy || loading} onClick={() => void load()}>Retry administration</button></p>}
      {!loading && !error && items.length === 0 && <p role="status">No test packages configured.</p>}
      {!loading && !error && !canManage && <p>Only Founder HQ can change pricing, inventory, eligibility and placement.</p>}
      {!loading && !error && canManage && items.map((p) => (
        <form
          key={`${p.id}:${p.updated_at}`}
          className="flex flex-wrap gap-3 rounded border p-3"
          onSubmit={async (e) => {
            e.preventDefault();
            if (!canManage || lock.current || loading || error) return;
            lock.current = true;
            setBusy(true);
            const f = new FormData(e.currentTarget);
            try {
              await updateSpotlightTestPackage({ data: {
                owner, packageId: p.id, updatedAt: p.updated_at,
                priceCents: Math.round(Number(f.get("price")) * 100),
                inventory: Number(f.get("inventory")),
                available: f.has("available"),
              } });
              await load();
              toast.success(
                "Test configuration saved; paid campaigns remain disabled",
              );
            } catch (e) {
              await load();
              toast.error(e instanceof Error ? e.message : "Save failed");
            } finally {
              lock.current = false;
              setBusy(false);
            }
          }}
        >
          <strong>{p.days} days</strong>
          <label>
            Test price (USD)
            <input
              className="field"
              name="price"
              type="number"
              required
              max="10000"
              min="0.5"
              step="0.01"
              defaultValue={p.price_cents / 100}
            />
          </label>
          <label>
            Planned slots
            <input
              className="field"
              name="inventory"
              type="number"
              required
              min="0"
              step="1"
              defaultValue={p.inventory}
            />
          </label>
          <label>
            <input
              name="available"
              type="checkbox"
              defaultChecked={p.available}
            />
            Planned availability
          </label>
          <button className="btn btn-outline" disabled={busy || loading || !!error}>
            Save test package
          </button>
        </form>
      ))}
      <h3 className="text-xl font-bold">Eligibility review</h3>
      {!loading && !error && campaigns.length === 0 && <p role="status">No campaigns awaiting review.</p>}
      {!loading && !error && campaigns.map((c) => (
        <div key={`${c.id}:${c.updated_at}`} className="space-y-3">
        {canManage ? <form
          className="rounded border p-3 space-y-2"
          onSubmit={async (e) => {
            e.preventDefault();
            if (!canManage || lock.current || loading || error) return;
            lock.current = true;
            const f = new FormData(e.currentTarget);
            setBusy(true);
            try {
              await reviewSpotlightDraft({ data: {
                owner, campaignId: c.id, updatedAt: c.updated_at,
                eligible: f.has("eligible"), note: String(f.get("note") ?? ""),
              } });
              await load();
              toast.success("Campaign eligibility updated.");
            } catch (e) {
              await load();
              toast.error(e instanceof Error ? e.message : "Review failed");
            } finally {
              lock.current = false;
              setBusy(false);
            }
          }}
        >
          <p>
            {c.target_type} · {c.status} · budget $
            {(c.budget_cents / 100).toFixed(2)}
          </p>
          <label>
            <input
              name="eligible"
              type="checkbox"
              defaultChecked={c.admin_eligible}
            />
            Eligible when fulfillment is available
          </label>
          <label>
            Review note
            <input
              className="field"
              name="note"
              maxLength={1000}
              defaultValue={c.admin_note}
            />
          </label>
          <button className="btn btn-outline" disabled={busy || loading || !!error}>
            Save eligibility
          </button>
        </form> : <p className="rounded border p-3">
          {c.target_type} · {c.admin_eligible ? "Marked eligible" : "Eligibility pending"}
        </p>}
        {canManage && <button type="button" className="btn btn-outline" aria-expanded={placementCampaign === c.id}
          onClick={() => setPlacementCampaign(placementCampaign === c.id ? undefined : c.id)}>
          {placementCampaign === c.id ? "Hide placement" : "Manage placement"}
        </button>}
        {canManage && placementCampaign === c.id && <SpotlightCampaignDelivery owner={owner}
          campaignId={c.id} reviewedAt={c.updated_at} founder eligible={c.admin_eligible} />}
        </div>
      ))}
    </section>
  );
}
