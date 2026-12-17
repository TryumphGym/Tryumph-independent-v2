import { Link } from "@tanstack/react-router";
import { useEffect, useRef, useState } from "react";
import {
  getSpotlightPlacement,
  type SpotlightSurface,
  getSpotlightPlacementReport,
  recordSpotlightDelivery,
  saveSpotlightPlacement,
} from "@/lib/spotlight-placement.functions";

type Placement = NonNullable<Awaited<ReturnType<typeof getSpotlightPlacement>>>;
type Report = Awaited<ReturnType<typeof getSpotlightPlacementReport>>;

function placementDestination(placement: Placement) {
  const id = placement.targetId;
  switch (placement.type) {
    case "profile":
      return { to: "/trainers/$id", params: { id } } as const;
    case "program":
      return { to: "/programs/$id", params: { id } } as const;
    case "workout":
      return { to: "/on-demand", search: { v: id } } as const;
    case "live":
      return { to: "/live", search: { classId: id } } as const;
  }
}

export function SpotlightDirectoryPlacement({
  owner,
  surface = "trainers",
}: {
  owner: string;
  surface?: SpotlightSurface;
}) {
  return (
    <SpotlightPlacementForContext
      key={`${owner}:${surface}`}
      owner={owner}
      surface={surface}
    />
  );
}

function SpotlightPlacementForContext({
  owner,
  surface,
}: {
  owner: string;
  surface: SpotlightSurface;
}) {
  const [placement, setPlacement] = useState<Placement | null>(null);
  const card = useRef<HTMLElement>(null);

  useEffect(() => {
    const request = new AbortController();
    let expiry: ReturnType<typeof setTimeout> | undefined;
    void getSpotlightPlacement({
      data: { owner, surface },
      signal: request.signal,
    })
      .then((item) => {
        if (!item || request.signal.aborted) return;
        const remaining = Date.parse(item.expiresAt) - Date.now();
        if (remaining <= 0) return;
        setPlacement(item);
        expiry = setTimeout(() => setPlacement(null), remaining);
      })
      .catch(() => undefined);
    return () => {
      request.abort();
      clearTimeout(expiry);
    };
  }, [owner, surface]);

  useEffect(() => {
    if (
      !placement ||
      !card.current ||
      typeof IntersectionObserver === "undefined"
    )
      return;
    let timer: ReturnType<typeof setTimeout> | undefined;
    let visible = false;
    let sent = false;
    const measure = () => {
      clearTimeout(timer);
      if (sent || !visible || document.visibilityState !== "visible") return;
      timer = setTimeout(() => {
        sent = true;
        void recordSpotlightDelivery({
          data: { owner, slotId: placement.id, event: "impression" },
        }).catch(() => undefined);
      }, 1_100);
    };
    const observer = new IntersectionObserver(
      ([entry]) => {
        visible = (entry?.intersectionRatio ?? 0) >= 0.5;
        measure();
      },
      { threshold: 0.5 },
    );
    observer.observe(card.current);
    document.addEventListener("visibilitychange", measure);
    return () => {
      observer.disconnect();
      clearTimeout(timer);
      document.removeEventListener("visibilitychange", measure);
    };
  }, [owner, placement]);

  if (!placement) return null;
  const recordOpen = () => {
    void recordSpotlightDelivery({
      data: { owner, slotId: placement.id, event: "click" },
    }).catch(() => undefined);
  };
  return (
    <aside
      ref={card}
      aria-label="Sponsored Spotlight"
      className="card my-4 space-y-2 p-4"
    >
      <p className="text-sm font-semibold">Sponsored · Tryumph Spotlight</p>
      <Link
        {...placementDestination(placement)}
        className="font-semibold underline"
        onClick={recordOpen}
      >
        {placement.title}
      </Link>
    </aside>
  );
}

function utcInput(value?: string) {
  return value ? new Date(value).toISOString().slice(0, 16) : "";
}

export function SpotlightCampaignDelivery({
  owner,
  campaignId,
  reviewedAt,
  founder = false,
  eligible = false,
}: {
  owner: string;
  campaignId: string;
  reviewedAt: string;
  founder?: boolean;
  eligible?: boolean;
}) {
  const [report, setReport] = useState<Report>();
  const [attempt, setAttempt] = useState(0);
  const [error, setError] = useState("");
  const [status, setStatus] = useState("");
  const busy = useRef(false);
  const [saving, setSaving] = useState(false);
  const retry = () => {
    setError("");
    setReport(undefined);
    setAttempt((previous) => previous + 1);
  };

  useEffect(() => {
    const request = new AbortController();
    void getSpotlightPlacementReport({
      data: { owner, campaignId, founder },
      signal: request.signal,
    })
      .then((result) => {
        if (!request.signal.aborted) setReport(result);
      })
      .catch(() => {
        if (!request.signal.aborted)
          setError("Could not load placement delivery.");
      });
    return () => request.abort();
  }, [attempt, campaignId, founder, owner]);

  return (
    <section className="space-y-2" aria-label="Spotlight delivery">
      {error && (
        <p role="alert">
          {error}{" "}
          <button type="button" className="underline" onClick={retry}>
            Reload delivery
          </button>
        </p>
      )}
      {status && <p role="status">{status}</p>}
      {report === undefined && !error && (
        <p role="status">Loading placement delivery…</p>
      )}
      {report === null && <p>No directory placement configured.</p>}
      {report && (
        <p className="text-sm">
          {report.issued} offers · {report.impressions} visible impressions ·{" "}
          {report.clicks} opens · {report.enrollments} program enrollments ·{" "}
          {report.verifiedEntries} verified class entries. Enrollments and
          entries are matched to the advertised item within ten minutes of
          opening it. These counts do not establish sales or causation.
        </p>
      )}
      {founder && report !== undefined && (
        <form
          className="space-y-3 rounded border p-3"
          onSubmit={async (event) => {
            event.preventDefault();
            if (busy.current) return;
            busy.current = true;
            setSaving(true);
            setError("");
            setStatus("");
            const fields = new FormData(event.currentTarget);
            try {
              await saveSpotlightPlacement({
                data: {
                  owner,
                  campaignId,
                  reviewedAt,
                  startsAt: new Date(
                    String(fields.get("start")) + "Z",
                  ).toISOString(),
                  endsAt: new Date(
                    String(fields.get("end")) + "Z",
                  ).toISOString(),
                  limit: Number(fields.get("limit")),
                  enabled: fields.has("enabled"),
                },
              });
              setStatus("Placement configuration saved.");
              retry();
            } catch {
              setError(
                "Could not save the placement. Verify the review, schedule and limit.",
              );
            } finally {
              busy.current = false;
              setSaving(false);
            }
          }}
        >
          <fieldset disabled={saving} className="grid gap-2 sm:grid-cols-2">
            <label>
              Starts (UTC)
              <input
                className="field block w-full"
                name="start"
                type="datetime-local"
                required
                defaultValue={utcInput(report?.startsAt)}
              />
            </label>
            <label>
              Ends (UTC)
              <input
                className="field block w-full"
                name="end"
                type="datetime-local"
                required
                defaultValue={utcInput(report?.endsAt)}
              />
            </label>
            <label>
              Maximum offers
              <input
                className="field block w-full"
                name="limit"
                type="number"
                min={1}
                max={1_000_000}
                required
                defaultValue={report?.limit}
              />
            </label>
            <label>
              <input
                name="enabled"
                type="checkbox"
                disabled={!eligible}
                defaultChecked={report?.enabled && eligible}
              />{" "}
              Eligible for gated directory delivery
            </label>
            <button className="btn btn-outline sm:col-span-2">
              Save complimentary placement schedule
            </button>
          </fieldset>
          <p className="text-sm">
            This placement is complimentary. Delivery requires separate site activation, and paid packages stay disabled.
          </p>
        </form>
      )}
    </section>
  );
}
