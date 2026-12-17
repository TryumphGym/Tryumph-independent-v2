import { useEffect, useRef, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { Link } from "@tanstack/react-router";
import { supabase } from "@/integrations/supabase/client";
import { useUserId } from "@/lib/community";
import {
  MEMBERSHIP_POLICY,
  parseCreatorPriceBounds,
  type CreatorOffer,
  type CreatorMembershipTier,
  type CreatorWorkout,
  type CreatorDashboard,
} from "@/lib/creators";
import {
  saveCreatorOffer,
  getCreatorDashboard,
  subscribeToCreator,
  cancelCreatorSubscription,
  creatorPaymentPortal,
  creatorCheckoutEnabled,
  setCreatorVideoAudience,
  getCreatorVideo,
} from "@/lib/creator.functions";
import { OnDemandPlayer } from "./OnDemandPlayer";
import { CreatorTierWizard } from "./CreatorTierWizard";
import { MembershipCoachingPanel } from "./MembershipCoaching";
const msg = (e: unknown) =>
  e instanceof Error ? e.message : "Membership action failed";
function useMembershipAction(viewer: string | null) {
  const active = useRef(false);
  const pending = useRef(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  useEffect(() => {
    active.current = true;
    return () => {
      active.current = false;
    };
  }, []);
  async function assertViewer() {
    if (!active.current) return false;
    const result = await supabase.auth.getUser();
    if (!active.current) return false;
    if (result.error || !viewer || result.data.user?.id !== viewer)
      throw new Error("Sign in again to manage your memberships.");
    return true;
  }
  async function run(action: () => Promise<void>) {
    if (pending.current || !viewer) return;
    pending.current = true;
    setBusy(true);
    setError("");
    try {
      if (await assertViewer()) await action();
    } catch (error) {
      if (active.current) setError(msg(error));
    } finally {
      pending.current = false;
      if (active.current) setBusy(false);
    }
  }
  return { busy, error, setError, assertViewer, run };
}
export function CreatorMembership({ trainerId }: { trainerId: string }) {
  const me = useUserId();
  return (
    <CreatorMembershipForViewer
      key={`${me}:${trainerId}`}
      trainerId={trainerId}
      me={me}
    />
  );
}
function CreatorMembershipForViewer({
  trainerId,
  me,
}: {
  trainerId: string;
  me: string | null;
}) {
  const [selected, setSelected] = useState<number>();
  const [consentedOffer, setConsentedOffer] = useState<string>();
  const { busy, error, setError, assertViewer, run } = useMembershipAction(me);
  const listing = useQuery({
    queryKey: ["creator-memberships", me, trainerId],
    gcTime: 0,
    retry: false,
    queryFn: async ({ signal }) => {
      const [offer, enabled, tiers] = await Promise.all([
        supabase
          .rpc("creator_offer_details", { p_trainer: trainerId })
          .abortSignal(signal),
        creatorCheckoutEnabled(),
        supabase
          .rpc("creator_membership_tiers", { p_trainer: trainerId })
          .abortSignal(signal),
      ]);
      if (offer.error || tiers.error || !Array.isArray(tiers.data))
        throw new Error("Membership information unavailable");
      const legacy =
        offer.data &&
        typeof offer.data === "object" &&
        !Array.isArray(offer.data) &&
        "trainerId" in offer.data
          ? (offer.data as unknown as CreatorOffer)
          : null;
      return {
        offer: legacy,
        enabled,
        tiers: tiers.data as unknown as CreatorMembershipTier[],
      };
    },
  });
  if (listing.isPending) return <p role="status">Loading memberships…</p>;
  if (listing.isError)
    return (
      <section
        className="card my-5 space-y-3 p-5"
        aria-label="Trainer memberships"
      >
        <p role="alert">Membership information unavailable.</p>
        <button
          type="button"
          className="btn btn-outline"
          disabled={listing.isFetching}
          onClick={() => {
            setConsentedOffer(undefined);
            void listing.refetch();
          }}
        >
          Retry membership information
        </button>
      </section>
    );
  const { offer, enabled, tiers } = listing.data;
  const tier = tiers.find((item) => item.tierNo === selected) ?? tiers[0];
  if (!tier && !offer) return null;
  const quote = tier
    ? `${tier.tierNo}:${tier.revision}:${tier.priceCents}`
    : `legacy:${offer?.priceCents}:${offer?.title}`;
  const consent = consentedOffer === quote;
  const benefits = tier?.benefits;
  return (
    <section className="card my-5 space-y-3 p-5">
      {tiers.length > 0 && (
        <label className="block">
          Membership tier
          <select
            className="field"
            value={tier?.tierNo}
            disabled={busy || listing.isFetching}
            onChange={(event) => {
              setSelected(Number(event.target.value));
              setConsentedOffer(undefined);
              setError("");
            }}
          >
            {tiers.map((item) => (
              <option key={item.tierNo} value={item.tierNo}>
                {item.title} · ${(item.priceCents / 100).toFixed(2)} / month
              </option>
            ))}
          </select>
        </label>
      )}
      <h2 className="text-xl font-bold">{tier?.title ?? offer?.title}</h2>
      <p className="whitespace-pre-wrap">
        {tier?.description ?? offer?.description}
      </p>
      <p className="font-bold">
        ${((tier?.priceCents ?? offer?.priceCents ?? 0) / 100).toFixed(2)} /
        month · optional
      </p>
      {benefits ? (
        <ul className="list-disc space-y-1 pl-5 text-sm">
          {benefits.liveClassesPerMonth !== 0 && (
            <li>
              {benefits.liveClassesPerMonth === -1
                ? 31
                : benefits.liveClassesPerMonth}{" "}
              included live classes per calendar month
              {benefits.scheduledLives && " · scheduled classes"}
              {benefits.memberOnlyLives && " · subscriber live classes"}
            </li>
          )}
          {benefits.programAccess !== "none" && (
            <li>
              {benefits.programAccess === "all"
                ? "Trainer programs included by this tier"
                : "Selected trainer programs"}
            </li>
          )}
          {benefits.memberVideos && <li>Subscriber workouts</li>}
          {benefits.earlyAccess && <li>Early workout access</li>}
          {benefits.trybePosts && <li>Subscriber Trybe posts</li>}
          {!!benefits.coachingCheckIns&&<li>{benefits.coachingCheckIns} private written coaching check-in(s) per paid billing period. No private session included.</li>}
        </ul>
      ) : (
        <p className="text-sm">{MEMBERSHIP_POLICY}</p>
      )}
      {me&&me!==trainerId&&offer?.subscribed&&<MembershipCoachingPanel key={me+":"+trainerId} owner={me} trainer={trainerId}/>}
      {offer?.subscribed ? (
        <p>
          Subscriber access is active.{" "}
          <Link className="underline" to="/account">
            Manage your subscriptions
          </Link>
        </p>
      ) : (
        <>
          <p>Free Trybe membership remains available.</p>
          {me && me !== trainerId && (tier || offer?.enabled) && enabled ? (
            <>
              <label className="flex gap-2 text-sm">
                <input
                  type="checkbox"
                  checked={consent}
                  disabled={busy || listing.isFetching}
                  onChange={(e) =>
                    setConsentedOffer(e.target.checked ? quote : undefined)
                  }
                />
                I understand this is an optional monthly subscription that
                renews until cancelled.
              </label>
              <button
                className="btn btn-primary"
                disabled={!consent || busy || listing.isFetching}
                onClick={() =>
                  void run(async () => {
                    const result = await subscribeToCreator({
                      data: {
                        owner: me,
                        trainerId,
                        consent: "monthly-auto-renew-v1",
                        ...(tier && {
                          tier: {
                            tierNo: tier.tierNo,
                            revision: tier.revision,
                          },
                        }),
                      },
                    });
                    if (await assertViewer())
                      window.location.assign(result.url);
                  })
                }
              >
                Subscribe to this trainer
              </button>
            </>
          ) : !me ? (
            <Link className="btn btn-outline" to="/account">
              Sign in for optional membership
            </Link>
          ) : (
            <p className="text-sm">
              New paid subscriptions are not active yet. You can still join the
              free community.
            </p>
          )}
        </>
      )}
      {error && <p role="alert">{error}</p>}
    </section>
  );
}
export function MemberSubscriptions() {
  const me = useUserId();
  return me ? <MemberSubscriptionsForViewer key={me} me={me} /> : null;
}
function MemberSubscriptionsForViewer({ me }: { me: string }) {
  const { busy, error, assertViewer, run } = useMembershipAction(me);
  const subscriptionQuery = useQuery({
    queryKey: ["member-subscriptions", me],
    gcTime: 0,
    retry: false,
    queryFn: () => getCreatorDashboard({ data: { owner: me } }),
  });
  const data = subscriptionQuery.isError ? undefined : subscriptionQuery.data;
  return (
    <section className="card my-5 space-y-3 p-5">
      <h2 className="text-xl font-bold">My optional trainer memberships</h2>
      <p className="text-sm">{MEMBERSHIP_POLICY}</p>
      {data?.subscriptions.map((s) => (
        <article key={s.id} className="space-y-2 rounded border p-3">
          <Link
            to="/trybes"
            search={{ t: `coach-${s.trainerId}` }}
            className="underline"
          >
            Open trainer Trybe
          </Link>
          <p>
            ${(s.priceCents / 100).toFixed(2)} / month · {s.billingStatus} ·{" "}
            {s.hasAccess ? "Paid access active" : "No current paid access"}
          </p>
          {s.accessUntil && (
            <p>Paid period ends {new Date(s.accessUntil).toLocaleString()}</p>
          )}
          {s.cancelAtPeriodEnd ? (
            <p>
              Renewal cancelled; paid access continues through the eligible paid
              period.
            </p>
          ) : (
            <button
              className="btn btn-outline"
              disabled={
                busy ||
                subscriptionQuery.isFetching ||
                s.billingStatus === "canceled"
              }
              onClick={() => {
                if (
                  !window.confirm(
                    "Cancel future monthly renewal? Your current eligible paid period remains available.",
                  )
                )
                  return;
                void run(async () => {
                  await cancelCreatorSubscription({ data: { owner: me, orderId: s.id } });
                  if (await assertViewer()) await subscriptionQuery.refetch();
                });
              }}
            >
              Cancel future renewal
            </button>
          )}
        </article>
      ))}
      {data && !data.subscriptions.length && (
        <p>
          No trainer subscriptions. Free Trybes and separately purchased
          programs remain available.
        </p>
      )}
      {subscriptionQuery.isPending && <p role="status">Loading memberships…</p>}
      {subscriptionQuery.isError && (
        <p role="alert">Subscription management unavailable.</p>
      )}
      <button
        type="button"
        className="btn btn-ghost"
        disabled={busy || subscriptionQuery.isFetching}
        onClick={() => void subscriptionQuery.refetch()}
      >
        {subscriptionQuery.isError
          ? "Retry memberships"
          : "Refresh memberships"}
      </button>
      {!!data?.subscriptions.length && (
        <button
          className="btn btn-outline"
          disabled={busy || subscriptionQuery.isFetching}
          onClick={() =>
            void run(async () => {
              const result = await creatorPaymentPortal({ data: { owner: me } });
              if (await assertViewer()) window.location.assign(result.url);
            })
          }
        >
          Manage membership payment method
        </button>
      )}
      {error && <p role="alert">{error}</p>}
    </section>
  );
}
export function CreatorOfferStudio() {
  const me = useUserId();
  return <CreatorOfferForViewer key={me ?? "signed-out"} me={me} />;
}
function CreatorOfferForViewer({ me }: { me: string | null }) {
  const [data, setData] = useState<CreatorDashboard | null>(null),
    [title, setTitle] = useState("My Trybe membership"),
    [description, setDescription] = useState(""),
    [price, setPrice] = useState("29.99"),
    [limits, setLimits] = useState({
      minimum: 50,
      maximum: 1000000,
      recommended: 2999,
    }),
    [enabled, setEnabled] = useState(false),
    [error, setError] = useState(""),
    [busy, setBusy] = useState(false),
    [attempt, setAttempt] = useState(0);
  const lock = useRef(false);
  const load = () => {
    if (me) void getCreatorDashboard({ data: { owner: me } })
      .then(setData)
      .catch((e) => setError(msg(e)));
  };
  useEffect(() => {
    let active = true;
    setData(null);
    setTitle("My Trybe membership");
    setDescription("");
    setPrice("29.99");
    setEnabled(false);
    setError("");
    if (me)
      void Promise.all([
        getCreatorDashboard({ data: { owner: me } }),
        supabase.rpc("creator_price_limits"),
      ])
        .then(([r, bounds]) => {
          if (!active) return;
          const limits = parseCreatorPriceBounds(bounds.data);
          if (bounds.error || !limits) throw new Error("Monthly price bounds unavailable");
          setLimits(limits);
          setPrice((limits.recommended / 100).toFixed(2));
          setData(r);
          if (r.offer) {
            setTitle(r.offer.title);
            setDescription(r.offer.description);
            setPrice((r.offer.price_cents / 100).toFixed(2));
            setEnabled(r.offer.enabled);
          }
        })
        .catch((e) => {
          if (active) setError(msg(e));
        });
    return () => {
      active = false;
    };
  }, [me, attempt]);
  return (
    <>
      <CreatorTierWizard />
    <section className="card my-5 space-y-3 p-5">
      <h2 className="text-xl font-bold">Legacy single-plan membership settings</h2>
      <p className="text-sm">
        This original single-plan setting is separate from the new tier drafts above.
        Do not enable paid membership checkout until tier-aware Stripe billing,
        access enforcement, and 80/20 live benefit accounting are tested.
        Previously agreed subscription prices and paid periods remain protected.
      </p>
      {data && (
        <p>
          {data.subscribers} active subscribers · $
          {(data.earnedCents / 100).toFixed(2)} allocated trainer earnings · $
          {(data.feesCents / 100).toFixed(2)} actual processing fees
        </p>
      )}
      {!data && !error && me && <p role="status">Loading legacy membership settings…</p>}
      {!data && error && (
        <button type="button" className="btn btn-outline" onClick={() => setAttempt((value) => value + 1)}>
          Retry membership settings
        </button>
      )}
      {data && me && (
        <details className="space-y-3">
          <summary className="cursor-pointer font-medium">Edit legacy offer</summary>
          <form
            className="space-y-3"
            onSubmit={(e) => {
              e.preventDefault();
              if (lock.current || !data) return;
              lock.current = true;
              setBusy(true);
              void saveCreatorOffer({
                data: {
                  owner: me,
                  title,
                  description,
                  priceCents: Math.round(Number(price) * 100),
                  enabled,
                },
              })
                .then(() => {
                  setError("");
                  load();
                })
                .catch((e) => setError(msg(e)))
                .finally(() => { lock.current = false; setBusy(false); });
            }}
          >
            <label className="block">
              Membership title
              <input
                className="field"
                required
                maxLength={120}
                value={title}
                onChange={(e) => setTitle(e.target.value)}
              />
            </label>
            <label className="block">
              What subscribers receive
              <textarea
                className="field"
                maxLength={3000}
                value={description}
                onChange={(e) => setDescription(e.target.value)}
              />
            </label>
            <label className="block">
              Monthly price (USD) — ${(limits.recommended / 100).toFixed(2)}{" "}
              recommended, your choice
              <input
                className="field"
                required
                type="number"
                min={limits.minimum / 100}
                max={limits.maximum / 100}
                step={0.01}
                value={price}
                onChange={(e) => setPrice(e.target.value)}
              />
            </label>
            <label className="flex gap-2">
              <input
                type="checkbox"
                checked={enabled}
                onChange={(e) => setEnabled(e.target.checked)}
              />
              Enable this paid offering after verification and payout setup
            </label>
            <button className="btn btn-primary" disabled={busy}>
              Save membership offer
            </button>
          </form>
        </details>
      )}
      {error && <p role="alert">{error}</p>}
    </section>
    </>
  );
}
export function CreatorVideoStudio() {
  const me = useUserId();
  return me?<VideoStudioForOwner key={me} me={me}/>:null;
}
function VideoStudioForOwner({me}:{me:string}){
  const action=useMembershipAction(me);
  const library = useQuery({
    queryKey: ["creator-protected-release-library", me],
    gcTime: 0,
    retry: false,
    queryFn: async ({ signal }) => {
      const result = await supabase.from("trainer_videos")
        .select("id,title,review_status,user_id")
        .eq("user_id", me).eq("access_scope", "program")
        .order("title").order("id").abortSignal(signal);
      if (result.error || !Array.isArray(result.data) || result.data.some((row) => row.user_id !== me))
        throw new Error("Protected library unavailable");
      return result.data;
    },
  });
  const videos = library.isSuccess ? library.data : [];
  const [selected, setSelected] = useState("");
  const [audience, setAudience] = useState<"public" | "subscribers" | "early">("subscribers");
  const [date, setDate] = useState("");
  const [confirmation, setConfirmation] = useState("");
  return (
    <section className="card my-5 space-y-3 p-5">
      <h2 className="text-xl font-bold">Subscriber-first video releases</h2>
      <p className="text-sm">
        Reuse an upload from your protected library. Publication always waits
        for approval; rejected or suspended content never releases. Scheduling
        runs from server time, even when your browser is closed.
      </p>
      {library.isPending && <p role="status">Loading protected videos…</p>}
      {library.isError && <p role="alert">Protected library unavailable.{" "}
        <button type="button" className="underline" disabled={library.isFetching}
          onClick={() => void library.refetch()}>Retry protected library</button>
      </p>}
      {library.isSuccess && videos.length === 0 && (
        <div className="space-y-2">
          <p>No protected videos yet. Upload a protected workout first.</p>
          <Link to="/studio" search={{ section: "content-library", view: "workouts" }}
            className="btn btn-outline">Open workout uploads</Link>
        </div>
      )}
      {videos.length > 0 && (
        <fieldset disabled={library.isFetching || action.busy} className="space-y-3">
          <label className="block">
            Protected video
            <select
              className="field"
              value={selected}
              onChange={(e) => setSelected(e.target.value)}
            >
              <option value="">Select a video</option>
              {videos.map((v) => (
                <option key={v.id} value={v.id}>
                  {v.title} · {v.review_status}
                </option>
              ))}
            </select>
          </label>
          <label className="block">
            Release mode
            <select
              className="field"
              value={audience}
              onChange={(e) => setAudience(e.target.value as typeof audience)}
            >
              <option value="subscribers">
                Subscribers Only indefinitely / cancel public release
              </option>
              <option value="early">Subscribers First, then Public</option>
              <option value="public">Public immediately after approval</option>
            </select>
          </label>
          {audience === "early" && (
            <label className="block">
              Public release in your local time (
              {Intl.DateTimeFormat().resolvedOptions().timeZone})
              <input
                className="field"
                type="datetime-local"
                value={date}
                onChange={(e) => setDate(e.target.value)}
              />
            </label>
          )}
          <button
            className="btn btn-primary"
            type="button"
            disabled={!videos.some(v=>v.id===selected) || (audience === "early" && (!date||!Number.isFinite(Date.parse(date))||Date.parse(date)<=Date.now()))}
            onClick={() => {
              setConfirmation("");
              void action.run(async () => {
                await setCreatorVideoAudience({
                  data: {
                    owner: me,
                    videoId: selected,
                    audience,
                    ...(audience === "early" ? { publicAt: new Date(date).toISOString() } : {}),
                  },
                });
                setConfirmation("Release settings saved. Previously public content may already have been copied.");
              });
            }}
          >
            Save / reschedule release
          </button>
        </fieldset>
      )}
      {action.error && <p role="alert">{action.error}</p>}
      {confirmation && <p role="status">{confirmation}</p>}
    </section>
  );
}
export function CreatorVideos({ trainerId }: { trainerId: string }) {
  const me = useUserId();
  return (
    <CreatorVideosForViewer
      key={`${me}:${trainerId}`}
      trainerId={trainerId}
      me={me}
    />
  );
}
function CreatorVideosForViewer({
  trainerId,
  me,
}: {
  trainerId: string;
  me: string | null;
}) {
  const playback = useMembershipAction(me);
  const [media, setMedia] = useState<Awaited<ReturnType<typeof getCreatorVideo>> | null>(null);
  const { setError } = playback;
  useEffect(() => {
    if (!media) return;
    const timer = window.setTimeout(() => {
      setMedia(null);
      setError("Workout access expired. Select Play to check access again.");
    }, Math.max(0, media.expiresAt - Date.now()));
    return () => window.clearTimeout(timer);
  }, [media, setError]);
  const releases = useQuery({
    queryKey: ["trainer-profile-releases", me, trainerId],
    gcTime: 0,
    retry: false,
    queryFn: async ({ signal }) => {
      const result = await supabase.rpc("creator_workouts", { p_trainer: trainerId }).abortSignal(signal);
      if (result.error || !Array.isArray(result.data)) throw new Error("Video releases unavailable");
      return result.data as unknown as CreatorWorkout[];
    },
  });

  return (
    <section className="my-5 space-y-3" aria-label="Trainer video releases">
      <h2 className="text-xl font-bold">Trainer video releases</h2>
      {releases.isPending && <p role="status">Loading video releases…</p>}
      {releases.isError && (
        <div className="space-y-2">
          <p role="alert">Could not load video releases.</p>
          <button className="btn btn-outline" type="button" disabled={releases.isFetching}
            onClick={() => void releases.refetch()}>Retry video releases</button>
        </div>
      )}
      {releases.isSuccess && !releases.data.length && <p>No video releases yet.</p>}
      {media && (
        <OnDemandPlayer
          video={media.video}
          initialUrl={media.url}
          onClose={() => setMedia(null)}
        />
      )}
      <div className="grid gap-3 sm:grid-cols-2">
        {releases.isSuccess && releases.data.map((v) => (
          <article className="card space-y-2 p-4" key={v.id}>
            <h3 className="font-bold">{v.title}</h3>
            <p>
              {v.minutes} min · {v.level} · {v.category}
            </p>
            <p className="text-sm">
              {v.isPublic
                ? "Free public workout"
                : v.audience === "early"
                  ? "Early Access"
                  : "Subscribers Only"}
            </p>
            {v.publicAt && !v.isPublic && (
              <p className="text-xs">
                Public release: {new Date(v.publicAt).toLocaleString()}
              </p>
            )}
            <p className="text-xs">
              Equipment: {v.equipment.split("|")[0] || "None specified"}
            </p>
            {v.isPublic ? (
              <Link
                className="btn btn-outline"
                to="/on-demand"
                search={{ v: v.id }}
              >
                Play free workout
              </Link>
            ) : me ? (
              <button className="btn btn-outline" type="button" disabled={playback.busy}
                onClick={() => void playback.run(async () => {
                  const video = await getCreatorVideo({ data: { videoId: v.id, owner: me } });
                  if (await playback.assertViewer()) setMedia(video);
                })}>
                Play subscriber workout
              </button>
            ) : <Link to="/account" className="btn btn-outline">Sign in to check access</Link>}
          </article>
        ))}
      </div>
      {playback.busy && <p role="status">Checking workout access…</p>}
      {playback.error && <p role="alert">{playback.error}</p>}
    </section>
  );
}
