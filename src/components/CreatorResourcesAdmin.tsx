import { useEffect, useRef, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { parseCreatorPriceBounds } from "@/lib/creators";
import { supabase } from "@/integrations/supabase/client";
import { AdminQueueStatus } from "./AdminQueueStatus";
import type { Json } from "@/integrations/supabase/types";
export function CreatorResourcesAdmin({ owner }: { owner: string }) {
  const [kind, setKind] = useState<"school" | "perks">("school");
  const [selected, setSelected] = useState("");
  const [busy, setBusy] = useState(false);
  const [feedback, setFeedback] = useState<{ message: string; error: boolean }>();
  const lock = useRef(false);
  const mounted = useRef(true);
  useEffect(() => {
    mounted.current = true;
    return () => { mounted.current = false; };
  }, []);
  const resources = useQuery({
    queryKey: ["admin-creator-resources", owner], retry: false, gcTime: 0,
    queryFn: async ({ signal }) => {
      const [tutorials, perks] = await Promise.all([
        supabase.from("school_tutorials").select("*").order("title").abortSignal(signal),
        supabase.from("creator_perks").select("*").order("partner").abortSignal(signal),
      ]);
      if (tutorials.error || perks.error || !Array.isArray(tutorials.data) || !Array.isArray(perks.data))
        throw new Error("Creator resources unavailable");
      return { tutorials: tutorials.data, perks: perks.data };
    },
  });
  const { tutorials, perks } = resources.data ?? { tutorials: [], perks: [] };
  const state = resources.isFetching || resources.isPending ? "loading" : resources.isError ? "error" : "ready";
  const tutorial = tutorials.find((t) => t.id === selected),
    perk = perks.find((t) => t.id === selected);
  return (
    <section className="card space-y-4 p-6">
      <h2 className="text-2xl font-bold">
        Creator Perks & Tryumph School administration
      </h2>
      <p>
        Only administrators can save these resources. Verify partner terms and
        tutorial accuracy before publishing. Unfinished tutorials stay drafts.
      </p>
      {feedback && <p role={feedback.error ? "alert" : "status"}>{feedback.message}</p>}
      <AdminQueueStatus state={state} label="creator resources" retry={() => void resources.refetch()}>
      <label>
        Resource type
        <select
          className="field"
          disabled={busy}
          value={kind}
          onChange={(e) => {
            setKind(e.target.value as "school" | "perks");
            setSelected("");
          }}
        >
          <option value="school">Tryumph School</option>
          <option value="perks">Creator Perks</option>
        </select>
      </label>
      <label>
        Edit resource
        <select
          className="field"
          disabled={busy}
          value={selected}
          onChange={(e) => setSelected(e.target.value)}
        >
          <option value="">Create new</option>
          {kind === "school"
            ? tutorials.map((t) => (
                <option value={t.id} key={t.id}>
                  {t.published ? "Published" : "Draft"} · {t.title}
                </option>
              ))
            : perks.map((p) => (
                <option value={p.id} key={p.id}>
                  {p.published ? "Published" : "Disabled"} · {p.partner}
                </option>
              ))}
        </select>
      </label>
      <form
        key={`${kind}:${selected}`}
        className="grid gap-3"
        onSubmit={async (e) => {
          e.preventDefault();
          if (lock.current || resources.isFetching || !resources.isSuccess) return;
          const f = new FormData(e.currentTarget),
            v = (k: string) => String(f.get(k) ?? "");
          lock.current = true;
          setBusy(true);
          setFeedback(undefined);
          try {
            const auth = await supabase.auth.getUser();
            if (auth.error || auth.data.user?.id !== owner || !mounted.current) throw new Error("Account changed");
            if (kind === "school") {
              const screenshots = v("screenshots")
                .split("\n")
                .filter(Boolean)
                .map((line) => {
                  const [url, ...alt] = line.split(" | ");
                  return { url: url!.trim(), alt: alt.join(" | ").trim() };
                });
              const row = {
                audience: v("audience"),
                category: v("category"),
                title: v("title"),
                instructions: v("instructions"),
                screenshots: screenshots as Json,
                video_id: v("video_id") || null,
                published: f.has("published"),
              };
              const r = selected
                ? await supabase
                    .from("school_tutorials")
                    .update(row)
                    .eq("id", selected)
                : await supabase.from("school_tutorials").insert(row);
              if (r.error) throw r.error;
            } else {
              const row = {
                category: v("category"),
                partner: v("partner"),
                description: v("description"),
                eligibility: v("eligibility"),
                benefit: v("benefit"),
                redemption: v("redemption"),
                url: v("url") || null,
                disclosure: v("disclosure"),
                credential_pattern: v("credential_pattern"),
                expires_at: v("expires_at")
                  ? new Date(v("expires_at")).toISOString()
                  : null,
                published: f.has("published"),
              };
              const r = selected
                ? await supabase
                    .from("creator_perks")
                    .update(row)
                    .eq("id", selected)
                : await supabase.from("creator_perks").insert(row);
              if (r.error) throw r.error;
            }
            if (mounted.current) {
              setFeedback({ message: "Resource saved.", error: false });
              await resources.refetch();
            }
          } catch {
            if (mounted.current) setFeedback({
              message: "Could not confirm the resource save. Check the current resource before retrying.",
              error: true,
            });
          } finally {
            lock.current = false;
            if (mounted.current) setBusy(false);
          }
        }}
      >
        <fieldset disabled={busy} className="grid gap-3">
          {kind === "school" ? (
            <>
              <label>
                Audience
                <select
                  name="audience"
                  className="field"
                  defaultValue={tutorial?.audience ?? "creator"}
                >
                  <option value="creator">Creator Academy</option>
                  <option value="member">Member Help</option>
                  <option value="both">Both</option>
                </select>
              </label>
              <label>
                Category
                <input
                  name="category"
                  className="field"
                  required
                  maxLength={80}
                  defaultValue={tutorial?.category ?? "Creator Academy"}
                />
              </label>
              <label>
                Title
                <input
                  name="title"
                  className="field"
                  required
                  maxLength={160}
                  defaultValue={tutorial?.title}
                />
              </label>
              <label>
                Written instructions
                <textarea
                  name="instructions"
                  className="field min-h-40"
                  maxLength={20000}
                  defaultValue={tutorial?.instructions}
                />
              </label>
              <label>
                Screenshots — one HTTPS URL | accessible description per line
                <textarea
                  name="screenshots"
                  className="field"
                  defaultValue={(
                    tutorial?.screenshots as
                      { url: string; alt: string }[] | undefined
                  )
                    ?.map((i) => `${i.url} | ${i.alt}`)
                    .join("\n")}
                />
              </label>
              <label>
                Optional approved public video ID
                <input
                  name="video_id"
                  className="field"
                  defaultValue={tutorial?.video_id ?? ""}
                />
              </label>
            </>
          ) : (
            <>
              <label>
                Category
                <select
                  name="category"
                  className="field"
                  defaultValue={perk?.category ?? "education"}
                >
                  {["education", "equipment", "business", "growth"].map((c) => (
                    <option key={c}>{c}</option>
                  ))}
                </select>
              </label>
              {(
                [
                  "partner",
                  "description",
                  "eligibility",
                  "benefit",
                  "redemption",
                  "disclosure",
                  "credential_pattern",
                ] as const
              ).map((key) => (
                <label key={key}>
                  {key.replaceAll("_", " ")}
                  <textarea
                    name={key}
                    className="field"
                    required={key !== "credential_pattern"}
                    defaultValue={perk?.[key] ?? ""}
                  />
                </label>
              ))}
              <label>
                Redemption URL (optional)
                <input
                  type="url"
                  name="url"
                  className="field"
                  defaultValue={perk?.url ?? ""}
                />
              </label>
              <label>
                Expiration (optional)
                <input
                  type="datetime-local"
                  name="expires_at"
                  className="field"
                  defaultValue={perk?.expires_at?.slice(0, 16)}
                />
              </label>
            </>
          )}
          <label className="flex gap-2">
            <input
              type="checkbox"
              name="published"
              defaultChecked={
                kind === "school" ? tutorial?.published : perk?.published
              }
            />
            Publish verified, complete content
          </label>
          <button className="btn btn-primary">Save resource</button>
        </fieldset>
      </form>
      </AdminQueueStatus>
    </section>
  );
}
export function CreatorPriceBounds({ owner }: { owner: string }) {
  const saving = useRef(false);
  const mounted = useRef(true);
  useEffect(() => {
    mounted.current = true;
    return () => { mounted.current = false; };
  }, []);
  const [busy, setBusy] = useState(false);
  const [feedback, setFeedback] = useState<{ message: string; failed?: true }>();
  const bounds = useQuery({
    queryKey: ["creator-price-admin", owner], retry: false, gcTime: 0,
    queryFn: async ({ signal }) => {
      const result = await supabase.rpc("creator_price_limits").abortSignal(signal);
      const limits = parseCreatorPriceBounds(result.data);
      if (result.error || !limits) throw new Error("Price bounds unavailable");
      return limits;
    },
  });
  return (
    <section className="card min-w-0 space-y-3 p-5" aria-label="Monthly offer price bounds">
      <h2 className="text-xl font-bold">Monthly offer price bounds</h2>
      {bounds.isPending && <p role="status">Loading monthly price bounds…</p>}
      {bounds.isError && <p role="alert">Could not load current price bounds.{" "}
        <button type="button" className="underline" disabled={bounds.isFetching || busy}
          onClick={() => void bounds.refetch()}>Retry price bounds</button>
      </p>}
      {feedback && <p role={feedback.failed ? "alert" : "status"}>{feedback.message}</p>}
      {bounds.isSuccess && <details className="space-y-3">
        <summary className="cursor-pointer font-medium">Edit monthly price bounds</summary>
        <form className="space-y-3" key={JSON.stringify(bounds.data)} onSubmit={async (event) => {
          event.preventDefault();
          if (saving.current || bounds.isFetching) return;
          const fields = new FormData(event.currentTarget);
          const limits = parseCreatorPriceBounds(Object.fromEntries(
            ["minimum", "maximum", "recommended"].map((key) => [key, Math.round(Number(fields.get(key)) * 100)]),
          ));
          if (!limits) {
            setFeedback({ message: "The recommended price must be between the minimum and maximum.", failed: true });
            return;
          }
          saving.current = true;
          setBusy(true);
          setFeedback(undefined);
          try {
            const auth = await supabase.auth.getUser();
            if (auth.error || auth.data.user?.id !== owner || !mounted.current) throw new Error("Account changed");
            const result = await supabase.rpc("configure_creator_prices", {
              p_min: limits.minimum,
              p_max: limits.maximum,
              p_recommended: limits.recommended,
            });
            if (result.error) throw result.error;
            if (!mounted.current) return;
            const updated = await bounds.refetch();
            if (!updated.isSuccess || updated.data.minimum !== limits.minimum ||
              updated.data.maximum !== limits.maximum || updated.data.recommended !== limits.recommended)
              throw new Error("Saved values changed or unavailable");
            setFeedback({ message: "Monthly offer bounds saved. Existing subscription prices are preserved." });
          } catch {
            if (!mounted.current) return;
            await bounds.refetch();
            setFeedback({ message: "Could not confirm the new price bounds. Review current values before retrying.", failed: true });
          } finally {
            saving.current = false;
            if (mounted.current) setBusy(false);
          }
        }}>
          <fieldset className="min-w-0 space-y-3" disabled={busy || bounds.isFetching}>
            {(["minimum", "maximum", "recommended"] as const).map((key) => (
              <label key={key} className="block">
                {key} (USD)
                <input className="field" name={key} type="number" min="0.50" max="10000"
                  step="0.01" defaultValue={bounds.data[key] / 100} required />
              </label>
            ))}
            <button type="submit" className="btn btn-outline">Save bounds</button>
          </fieldset>
        </form>
      </details>}
    </section>
  );
}
