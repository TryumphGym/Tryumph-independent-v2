import { LIVE_ROOM_EARLY_MINUTES, liveRoomIsOpen } from "@/lib/live-room-window";
import { TrainerLiveSponsorshipPreference } from "@/components/TrainerLiveSponsorshipPreference";
import { LiveSponsorReport } from "@/components/LiveSponsorReport";
import { WorkoutComments } from "@/components/WorkoutComments";
import { CreatorContentSchedule } from "@/components/CreatorContentSchedule";
import { CreatorTrybePublisher } from "@/components/CreatorTrybePublisher";
import { StudioNavigation, StudioSubnav, STUDIO_SECTIONS } from "@/components/StudioNavigation";
import {
  CreatorComments,
  CreatorProgramAnalytics,
  CreatorAnalytics,
  AudienceDemandInsights,
  PartnershipInbox,
  CreatorPerks,
  TryumphSchool,
  SubscriberLive,
} from "@/components/CreatorBusiness";
import { TryumphSpotlight } from "@/components/TryumphSpotlight";
import { offersPrivateCoaching } from "@/lib/trainer-services";
import { WorkoutFocusEditor } from "@/components/WorkoutFocusEditor";
import {
  CreatorOfferStudio,
  CreatorVideoStudio,
} from "@/components/CreatorMembership";
import { DiscoveryFilters } from "@/components/DiscoveryFilters";
import { TrainerFocusEditor } from "@/components/TrainerFocusEditor";
import { TrainerProgramBuilder } from "@/components/TrainerProgramBuilder";
import { MemberSessions } from "@/components/MemberSessions";
import { CoachingRelationships } from "@/components/CoachingRelationships";
import { MembershipCoachingInbox } from "@/components/MembershipCoaching";
import { TrainerMessages } from "@/components/TrainerMessages";
import { ActiveMilestones } from "@/components/ActiveMilestones";
import { TrainerAchievementsPanel } from "@/components/TrainerAchievementBadges";
import { AccountNoticeCenter } from "@/components/AccountNoticeCenter";
import { RecordingManager } from "@/components/RecordingManager";
import { ClassManager } from "@/components/ClassManager";
import { TrainerWorkoutEditor } from "@/components/TrainerWorkoutEditor";
import {
  TrainerStoreManager,
  LegacyTrainerProgramManager,
} from "@/components/TrainerLaunchTools";
import { isExpired, isCurrentVerified, type CredentialRecord } from "@/lib/cpr";
import { SessionJoinButton } from "@/components/SessionJoin";
import { useQuery } from "@tanstack/react-query";
import { ClientOnly, createFileRoute, Link } from "@tanstack/react-router";
import { Lock, ShieldCheck } from "lucide-react";
import { lazy, Suspense, useEffect, useRef, useState } from "react";
import { toast } from "sonner";
import {
  CATEGORIES,
  EQUIPMENT,
  FRIENDLY,
  TRAINING_TIMES,
  encodeEquipment,
} from "@/lib/data";
import { validateBreaks, BREAK_LENGTHS, parseBreaks } from "@/lib/adBreaks";
import { useStore, type MealPlan, type TrainerVideo } from "@/lib/store";
import { Avatar, PageHeader } from "@/components/Avatar";
import { MenuBoard } from "@/components/MenuBoard";
import {
  getPayoutStatus,
  startPayoutOnboarding,
} from "@/lib/payouts.functions";
import {
  RolePicker,
  CertManager,
  YouthConsent,
  useYouthStatus,
} from "@/components/CoachCredentials";
import { useCloudMenu, useShares, shareCode } from "@/lib/menus";
import { useUserId } from "@/lib/community";
import type { BusyRow } from "@/lib/availability";
import { supabase } from "@/integrations/supabase/client";
import { FITNESS_GOALS, goalsOf } from "@/lib/fitness-goals";
import { isLaunchWorkout } from "@/lib/launch";
import { MultiDropdown } from "@/components/WorkoutFilters";

export const Route = createFileRoute("/studio")({
  validateSearch: (search: Record<string, unknown>): { section?: string; view?: string } => ({
    ...(typeof search["section"] === "string" ? { section: search["section"] } : {}),
    ...(typeof search["view"] === "string" ? { view: search["view"] } : {}),
  }),
  head: () => ({
    meta: [
      { title: "Trainer Studio — Tryumph Gym" },
      {
        name: "description",
        content:
          "Analytics, calendar, on-demand uploads, Trybe store and client menus for Tryumph trainers.",
      },
      { property: "og:title", content: "Trainer Studio — Tryumph Gym" },
      {
        property: "og:description",
        content: "Run your fitness business from one place.",
      },
      { name: "robots", content: "noindex" },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
    ],
  }),
  component: Studio,
});

const TABS = STUDIO_SECTIONS;
const sectionKey = (s: string) => s.toLowerCase().replace(/[^a-z0-9]+/g, "-");
function Studio() {
  const me = useUserId();
  return <StudioForIdentity key={me ?? "signed-out"} me={me} />;
}
function StudioForIdentity({ me }: { me: string | null }) {
  const { s, profileStatus, retryProfile } = useStore();
  const accountReady = me !== null && s.signedIn && s.accountId === me;
  const { section, view } = Route.useSearch();
  const navigate = Route.useNavigate();
  const tab = TABS.find((t) => sectionKey(t) === section) ?? "Dashboard";
  const setTab = (t: (typeof TABS)[number]) =>
    void navigate({ search: { section: sectionKey(t) } });
  const setView = (next: string) =>
    void navigate({ search: { section: sectionKey(tab), view: next } });
  const activeView = (allowed: string[], fallback: string) =>
    view && allowed.includes(view) ? view : fallback;
  const subnav = (options: { id: string; label: string }[], fallback: string) => (
    <StudioSubnav options={options} active={activeView(options.map(x => x.id), fallback)} onSelect={setView} />
  );
  const profile = useQuery({
    queryKey: ["studio-account-role", me],
    enabled: me !== null,
    retry: false,
    queryFn: async ({ signal }) => {
      if (!me) throw new Error("Sign in first");
      const { data, error } = await supabase.from("profiles").select("role").eq("id", me).abortSignal(signal).single();
      if (error || (data?.role !== "trainer" && data?.role !== "member")) throw new Error("Trainer account unavailable");
      return data.role;
    },
  });
  const credentials = useQuery({
    queryKey: ["studio-certification-status", me],
    enabled: accountReady && profile.data === "trainer",
    retry: false,
    queryFn: async ({ signal }) => {
      if (!me) throw new Error("Sign in first");
      const [certifications, eligibility] = await Promise.all([
        supabase.from("certifications").select("name,status,expires,verified_at,verified_by")
          .eq("user_id", me).abortSignal(signal),
        supabase.rpc("trainer_is_eligible", { p_user_id: me, p_live: false }).abortSignal(signal),
      ]);
      if (certifications.error || eligibility.error || !Array.isArray(certifications.data) || typeof eligibility.data !== "boolean")
        throw new Error("Certifications unavailable");
      return { records: certifications.data as CredentialRecord[], verified: eligibility.data === true };
    },
  });
  if (me && (profile.isPending || profile.isError || (profile.data === "trainer" && !accountReady))) {
    return <section className="card mx-auto max-w-lg p-8 text-center" aria-label="Trainer Studio access">
      <h1 className="text-2xl font-bold">Trainer Studio</h1>
      {profile.isError ? <div role="alert" className="space-y-3">
        <p>Unable to verify your trainer account. No creator tools have been opened.</p>
        <button type="button" className="btn btn-outline" onClick={() => void profile.refetch()}>Retry account check</button>
      </div> : profileStatus === "error" ? <div role="alert" className="space-y-3">
        <p>Could not load your trainer workspace. Please try again.</p>
        <button type="button" className="btn btn-outline" onClick={retryProfile}>Retry workspace</button>
      </div> : <p role="status">Checking your trainer account…</p>}
      <Link to="/account" className="btn btn-ghost mt-3">Go to account</Link>
    </section>;
  }
  if (!accountReady || profile.data !== "trainer") {
    return (
      <div className="card mx-auto max-w-lg p-8 text-center">
        <h1 className="text-2xl font-bold">Trainer Studio</h1>
        <p className="mt-2 text-muted-foreground">
          Sign in with a trainer account to manage classes and earnings.
        </p>
        <div className="mt-6 flex flex-wrap justify-center gap-2">
          <Link to="/account" className="btn btn-primary">Go to account</Link>
          <Link to="/for-trainers" className="btn btn-ghost">Why teach on Tryumph</Link>
        </div>
      </div>
    );
  }
  const tr = s.extra.trainer;
  const verified = credentials.isSuccess && credentials.data.verified;
  const certStatus = credentials.isSuccess ? credentials.data.records : [];
  const expiredUnreplaced = certStatus.filter(
    (cert) =>
      isExpired(cert.expires) &&
      cert.status === "verified" &&
      !certStatus.some(
        (current) =>
          current.name.toLowerCase() === cert.name.toLowerCase() &&
          isCurrentVerified(current),
      ),
  );
  const credentialsPaused = expiredUnreplaced.length > 0;
  const creationUnavailable = !credentials.isSuccess || credentialsPaused;
  const certificationLabel = credentials.isPending ? "Checking certifications…"
    : credentials.isError ? "Certification status unavailable" : undefined;
  return (
    <StudioNavigation active={tab} verified={verified} verificationLabel={certificationLabel}
      uploadsPaused={creationUnavailable} onSelect={setTab}>
      {credentials.isError && (
        <div className="card flex flex-wrap items-center gap-3 p-4">
          <p role="alert">Could not verify trainer certifications. Creation tools are paused until the check succeeds.</p>
          <button className="btn btn-outline" type="button" onClick={() => void credentials.refetch()}>Retry certifications</button>
        </div>
      )}
      {credentialsPaused && (
        <div role="alert" className="card border-amber-500/60 p-5">
          <p className="font-bold">
            Trainer certifications expired — activity paused
          </p>
          <p className="text-sm">
            Please update your certification(s) in Settings to continue
            uploading new content or hosting live classes. Previously approved
            videos remain available.
          </p>
          <p className="mt-2 text-xs">
            {expiredUnreplaced.map((x) => x.name).join(", ")}
          </p>
        </div>
      )}
      {tab === "Dashboard" && (
        <>
          <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
            {([
              ["Upload a workout", "Content Library", "Create a new on-demand class"],
              ["Schedule a live class", "Live Studio", "Plan a session for your audience"],
              ["Build a program", "Programs", "Design a training plan"],
              ["See your earnings", "Earnings & Payouts", "Review your verified payout totals"],
              ["Manage your Trybe", "Trybe & Community", "Connect with members"],
              ["Check messages", "Messages & Partnerships", "Member questions and inquiries"],
            ] as const).map(([label, target, description]) => (
              <button key={target} type="button" onClick={() => setTab(target)} className="card p-4 text-left transition-colors hover:border-primary">
                <span className="font-semibold">{label} →</span>
                <span className="mt-1 block text-sm text-muted-foreground">{description}</span>
              </button>
            ))}
          </div>
          {me && <CreatorContentSchedule key={me} owner={me} />}
          <AccountNoticeCenter trainer />
          <ActiveMilestones days={s.activeDays} role="trainer" />
          {me && <TrainerAchievementsPanel trainerId={me} />}
          <CreatorAnalytics />
        </>
      )}
      {tab === "Settings" && (
        <>
          {subnav([{id:"profile",label:"Profile & specialties"},{id:"credentials",label:"Certifications"},{id:"preferences",label:"Account settings"}], "profile")}
          {activeView(["profile","credentials","preferences"],"profile")==="profile" && <><TrainerProfileTab /><TrainerFocusEditor /></>}
          {activeView(["profile","credentials","preferences"],"profile")==="credentials" && (
            <div className="card space-y-6 p-6">
              <RolePicker /><CertManager />
              <p className="text-xs text-muted-foreground">Update your training and CPR/AED proof whenever it changes. Expiring credentials can pause new uploads and hosting.</p>
            </div>
          )}
          {activeView(["profile","credentials","preferences"],"profile")==="preferences" && (
            <>
              <div className="card p-6">
                <p className="mb-3 text-sm text-muted-foreground">Infrequently changed notifications and workout preferences are kept with your main account.</p>
                <Link to="/account" className="btn btn-outline">Open Account Settings</Link>
              </div>
              {me && <TrainerLiveSponsorshipPreference key={me} trainerId={me} />}
            </>
          )}
        </>
      )}
      {tab === "Live Studio" && (
        <>
          {subnav([{id:"schedule",label:"Schedule & overview"},{id:"calendar",label:"Calendar"},{id:"sessions",label:"Clients & reservations"},{id:"classes",label:"Manage live classes"},{id:"recordings",label:"Recordings"},{id:"subscriber",label:"Subscriber lives"}], "schedule")}
          {activeView(["schedule","calendar","sessions","classes","recordings","subscriber"],"schedule")==="schedule" && !creationUnavailable && <Overview me={me} />}
          {activeView(["schedule","calendar","sessions","classes","recordings","subscriber"],"schedule")==="calendar" && <CalendarTab />}
          {activeView(["schedule","calendar","sessions","classes","recordings","subscriber"],"schedule")==="sessions" && <MemberSessions trainer />}
          {activeView(["schedule","calendar","sessions","classes","recordings","subscriber"],"schedule")==="classes" && <ClassManager />}
          {activeView(["schedule","calendar","sessions","classes","recordings","subscriber"],"schedule")==="recordings" && <RecordingManager />}
          {activeView(["schedule","calendar","sessions","classes","recordings","subscriber"],"schedule")==="subscriber" && !creationUnavailable && <SubscriberLive />}
        </>
      )}
      {tab === "Content Library" && !creationUnavailable && (
        <>
          {subnav([{id:"workouts",label:"Your videos & uploads"},{id:"visibility",label:"Membership video access"},{id:"comments",label:"Workout discussions"},{id:"playlists",label:"Playlists"}], "workouts")}
          {activeView(["workouts","visibility","comments","playlists"],"workouts")==="workouts" && <Uploads key={me??"signed-out"} />}
          {activeView(["workouts","visibility","comments","playlists"],"workouts")==="visibility" && <CreatorVideoStudio />}
          {activeView(["workouts","visibility","comments","playlists"],"workouts")==="comments" && <WorkoutComments />}
          {activeView(["workouts","visibility","comments","playlists"],"workouts")==="playlists" && <LegacyTrainerProgramManager />}
        </>
      )}
      {tab === "Programs" && (
        <>
          {subnav([{id:"builder",label:"Program builder"},{id:"offers",label:"Membership & offers"}], "builder")}
          {activeView(["builder","offers"],"builder")==="builder" && <TrainerProgramBuilder />}
          {activeView(["builder","offers"],"builder")==="offers" && <CreatorOfferStudio />}
        </>
      )}
      {tab === "Trybe & Community" && (
        <>
          {subnav([{id:"posts",label:"Trybe posts"},{id:"comments",label:"Community discussions"},{id:"store",label:"Your store"}], "posts")}
          {activeView(["posts","comments","store"],"posts")==="posts" && me && (
            <div className="space-y-4">
              <CreatorTrybePublisher key={me} viewer={me} />
              <Link className="btn btn-outline" to="/trybes" search={{ t: `coach-${me}` }}>Open my Trybe</Link>
            </div>
          )}
          {activeView(["posts","comments","store"],"posts")==="comments" && <CreatorComments />}
          {activeView(["posts","comments","store"],"posts")==="store" && <StoreTab />}
        </>
      )}
      {tab === "Messages & Partnerships" && (
        <>
          {subnav([{id:"messages",label:"Member messages"},{id:"partnerships",label:"Work With Me inquiries"},{id:"coaching",label:"Coaching clients"}], "messages")}
          {activeView(["messages","partnerships","coaching"],"messages")==="messages" && <TrainerMessages />}
          {activeView(["messages","partnerships","coaching"],"messages")==="partnerships" && <PartnershipInbox />}
          {activeView(["messages","partnerships","coaching"],"messages")==="coaching" && me && <><MembershipCoachingInbox key={"membership:"+me} owner={me} trainer/><CoachingRelationships key={me} userId={me} trainer /></>}
        </>
      )}
      {tab === "Analytics" && (
        <>
          {subnav([{id:"business",label:"Business overview"},{id:"programs",label:"Program analytics"},{id:"demand",label:"Audience demand"},{id:"sponsorships",label:"Live sponsorships"}], "business")}
          {activeView(["business","programs","demand","sponsorships"],"business")==="business" && <CreatorAnalytics />}
          {activeView(["business","programs","demand","sponsorships"],"business")==="programs" && <CreatorProgramAnalytics />}
          {activeView(["business","programs","demand","sponsorships"],"business")==="demand" && <AudienceDemandInsights />}
          {activeView(["business","programs","demand","sponsorships"],"business")==="sponsorships" && <LiveSponsorReport view="trainer" />}
        </>
      )}
      {tab === "Bookings & Clients" && (
        <>
          {subnav([{id:"calendar",label:"Calendar & availability"},{id:"clients",label:"Client sessions"}], "calendar")}
          {activeView(["calendar","clients"],"calendar")==="calendar" && <CalendarTab />}
          {activeView(["calendar","clients"],"calendar")==="clients" && <MemberSessions trainer />}
        </>
      )}
      {tab === "Earnings & Payouts" && <Payouts />}
      {tab === "Creator Perks" && <CreatorPerks />}
      {tab === "Tryumph School" && <TryumphSchool trainerView />}
      {tab === "Marketing & Spotlight" && <TryumphSpotlight />}
      {creationUnavailable && (tab === "Content Library" || (tab === "Live Studio" &&
        ["schedule", "subscriber"].includes(activeView(["schedule","calendar","sessions","classes","recordings","subscriber"], "schedule")))) && (
        <div className="card space-y-2 p-5">
          <p>{credentials.isPending ? "Checking certification status before opening creation tools."
            : "New uploads and live hosting require current verified credentials."}</p>
          <Link to="/studio" search={{ section: "settings", view: "credentials" }} className="btn btn-outline">Open certifications</Link>
          {tab === "Live Studio" && <Link to="/studio" search={{ section: "live-studio", view: "classes" }}
            className="btn btn-ghost">Manage existing classes</Link>}
        </div>
      )}
    </StudioNavigation>
  );
}

function NutritionOverview() {
  const { s } = useStore();
  const stats = [
    ["1-on-1 consults (month)", String(s.bookings.length)],
    ["Rate per session", `$${s.extra.trainer.rate}`],
    ["Certifications", String(s.extra.trainer.certs.length)],
    ["Specialties", String(s.extra.trainer.specialties.length)],
  ];
  return (
    <div className="space-y-4">
      <div className="grid gap-3 sm:grid-cols-4">
        {stats.map(([k, v]) => (
          <div key={k} className="card p-4">
            <p className="text-xs text-muted-foreground">{k}</p>
            <p className="text-2xl font-bold">{v}</p>
          </div>
        ))}
      </div>
      <div className="card p-5 text-sm text-muted-foreground">
        Your nutrition business runs on 1-on-1 consults. When a client books
        you, their meal plan appears under Client menus so you can shape it.
        Want to teach live classes too? Add "Trainer" under the Credentials tab.
      </div>
    </div>
  );
}

function Overview({ me }: { me: string }) {
  const { s, set, uid } = useStore();
  const [f, setF] = useState({
    title: "",
    category: "Strength",
    level: "Beginner",
    when: "",
    description: "",
  });
  const [seatCapacity,setSeatCapacity]=useState("");
  const [freeEnabled,setFreeEnabled]=useState(false),[freeClass,setFreeClass]=useState(false);
  useEffect(()=>{let active=true;setFreeEnabled(false);setFreeClass(false);if(me)void supabase.rpc("free_community_live_creation_enabled").then(r=>{if(active)setFreeEnabled(!r.error&&r.data===true);});return()=>{active=false;};},[me]);
  const [live, setLive] = useState(false);
  const [liveTags, setLiveTags] = useState<string[]>([]),
    [equipmentNotes, setEquipmentNotes] = useState(""),
    [modifications, setModifications] = useState(""),
    [liveIntensity, setLiveIntensity] = useState("");
  const eligibility = useQuery({
    queryKey: ["studio-live-eligibility", me],
    queryFn: async ({ signal }) => {
      const { data, error } = await supabase
        .rpc("trainer_is_eligible", { p_user_id: me, p_live: true })
        .abortSignal(signal);
      if (error) throw error;
      return data === true;
    },
    retry: false,
  });
  const approvedVideos = useQuery({
    queryKey: ["studio-approved-video-count", me, s.extra.trainer.videos.length],
    queryFn: async ({ signal }) => {
      const { data, error } = await supabase
        .rpc("creator_live_video_count", { p_trainer: me })
        .abortSignal(signal);
      if (error) throw error;
      return data ?? 0;
    },
    retry: false,
  });
  const unlocked = eligibility.isSuccess && !eligibility.isFetching && eligibility.data;
  const [st, setSt] = useState<Awaited<
    ReturnType<typeof getPayoutStatus>
  > | null>(null);
  useEffect(() => {
    getPayoutStatus()
      .then(setSt)
      .catch(() => setSt(null));
  }, []);
  const money = (c: number) => `$${(c / 100).toFixed(2)}`;
  const livesHeld = st?.stats.liveClassesMonth ?? 0;
  const att = st?.stats.liveAttendanceMonth ?? 0;
  const analytics = [
    ["Live attendance (30 days)", st ? String(att) : "—"],
    [
      "Avg per live",
      st ? (livesHeld ? String(Math.round(att / livesHeld)) : "0") : "—",
    ],
    ["Ad revenue share", st ? money(st.bySource.ads) : "—"],
    ["1-on-1 earnings", st ? money(st.bySource.oneonone) : "—"],
    ["1-on-1 sessions", st ? String(st.stats.oneononeSessions) : "—"],
    ["Followers", st ? String(st.stats.followers) : "—"],
    ["Trybe members", st ? String(st.stats.trybeMembers) : "—"],
    [
      "Approved on-demand videos (optional)",
      approvedVideos.isError ? "Unavailable" : approvedVideos.isPending ? "Loading…" : String(approvedVideos.data),
    ],
  ];
  return (
    <div className="space-y-6">
      <section className="grid grid-cols-2 gap-4 md:grid-cols-4">
        {analytics.map(([l, v]) => (
          <div key={l} className="card p-5">
            <p className="font-display text-3xl font-bold">{v}</p>
            <p className="text-sm text-muted-foreground">{l}</p>
          </div>
        ))}
      </section>
      <div className="grid gap-6 lg:grid-cols-2">
        <Payouts />
        <section className="card space-y-3 p-6">
          <h2 className="text-xl font-bold">Schedule a live class</h2>
          {eligibility.isPending || eligibility.isFetching ? (
            <p role="status" className="text-sm text-muted-foreground">Checking your credentials…</p>
          ) : eligibility.isError ? (
            <div className="rounded-xl bg-secondary p-4 text-sm">
              <p role="alert">We couldn’t check your credentials. Try again to schedule a live class.</p>
              <button type="button" className="btn btn-outline mt-2" onClick={() => void eligibility.refetch()}>
                Retry credential check
              </button>
            </div>
          ) : !unlocked ? (
            <div className="rounded-xl bg-secondary p-4 text-sm">
              <p className="font-semibold">
                Current verified credentials are required to host.
                Paid classes also require an eligible payout account.
              </p>
              <p className="mt-2 text-muted-foreground">
                Optional profile checklist: add a photo, biography,
                introduction, sample workouts and your first service. These
                recommendations do not gate live classes.
              </p>
            </div>
          ) : (
            <>
              <input
                className="field"
                aria-label="Class title"
                placeholder="Class title"
                value={f.title}
                onChange={(e) => setF({ ...f, title: e.target.value })}
              />
              <div className="grid grid-cols-2 gap-3">
                <select
                  className="field"
                  aria-label="Class category"
                  value={f.category}
                  onChange={(e) => setF({ ...f, category: e.target.value })}
                >
                  {CATEGORIES.map((c) => (
                    <option key={c}>{c}</option>
                  ))}
                </select>
                <select
                  className="field"
                  aria-label="Experience level"
                  value={f.level}
                  onChange={(e) => setF({ ...f, level: e.target.value })}
                >
                  {[
                    "Beginner",
                    "Intermediate",
                    "Advanced",
                    "Postpartum",
                    "All levels",
                  ].map((c) => (
                    <option key={c}>{c}</option>
                  ))}
                </select>
              </div>
              <input
                type="datetime-local"
                className="field"
                aria-label="Class date and time"
                value={f.when}
                onChange={(e) => setF({ ...f, when: e.target.value })}
              />
              <textarea
                className="field"
                aria-label="Class description"
                placeholder="Description"
                value={f.description}
                onChange={(e) => setF({ ...f, description: e.target.value })}
              />
              <label className="block">
                Intensity
                <select
                  className="field"
                  value={liveIntensity}
                  onChange={(e) => setLiveIntensity(e.target.value)}
                >
                  <option value="">Not assessed</option>
                  {["gentle", "moderate", "challenging"].map((v) => (
                    <option key={v}>{v}</option>
                  ))}
                </select>
              </label>
              <DiscoveryFilters
                value={liveTags}
                onChange={setLiveTags}
                editor
              />
              <label>
                Equipment requirements
                <input
                  className="field"
                  value={equipmentNotes}
                  onChange={(e) => setEquipmentNotes(e.target.value)}
                  maxLength={1000}
                />
              </label>
              <label>
                Modifications and intensity
                <textarea
                  className="field"
                  value={modifications}
                  onChange={(e) => setModifications(e.target.value)}
                  maxLength={2000}
                />
              </label>
              <label className="block">Member seat limit (optional)<input className="field" type="number" min={1} max={10000} step={1} value={seatCapacity} onChange={e=>setSeatCapacity(e.target.value)}/><span className="text-xs text-muted-foreground">Leave blank for no configured limit. The host does not count toward seats.</span></label>
              {freeEnabled&&<label className="flex items-center gap-2"><input type="checkbox" checked={freeClass} onChange={e=>setFreeClass(e.target.checked)}/>Offer this community class free ($0; no token or membership allowance)</label>}
              {!st?.enabled && (
                <p className="text-sm">
                  Connect an eligible payout account before scheduling a new
                  paid class. Existing paid sessions keep their credential and
                  attendance checks.
                </p>
              )}
              <button
                className="btn btn-primary w-full"
                disabled={!f.title || !f.when || !unlocked || !st?.enabled}
                onClick={async () => {
                  if (!me || !unlocked) {
                    toast.error(
                      "Current verified credentials and payout eligibility are required to schedule.",
                    );
                    return;
                  }
                  const capacity=seatCapacity.trim()===""?null:Number(seatCapacity);
                  if(capacity!==null&&(!Number.isInteger(capacity)||capacity<1||capacity>10000)){toast.error("Enter a whole seat limit from 1 to 10,000.");return;}
                  const when = new Date(f.when);
                  if (
                    Number.isNaN(when.getTime()) ||
                    when.getTime() <= Date.now()
                  ) {
                    toast.error("Choose a future class time.");
                    return;
                  }
                  const { error } = await supabase
                    .from("live_sessions")
                    .insert({
                      trainer_id: me,
                      trainer_name: s.name,
                      title: f.title,
                      category: f.category,
                      level: f.level,
                      starts_at: when.toISOString(),
                      description: f.description,
                      discovery_tags: liveTags,
                      intensity: liveIntensity,
                      equipment_notes: equipmentNotes,
                      modification_notes: modifications,
                      seat_capacity: capacity,
                      price_cents: freeEnabled&&freeClass?0:500,
                    });
                  if (error) {
                    toast.error(
                      "Couldn't schedule this class. Please try again.",
                    );
                    return;
                  }
                  set((x) => ({
                    ...x,
                    scheduled: [...x.scheduled, { ...f, id: uid() }],
                    extra: {
                      ...x.extra,
                      trainer: {
                        ...x.extra.trainer,
                        blocks: [
                          ...x.extra.trainer.blocks,
                          {
                            id: uid(),
                            date: f.when.slice(0, 10),
                            label: `Live: ${f.title}`,
                            kind: "live",
                            time: f.when.slice(11, 16) || undefined,
                          },
                        ],
                      },
                    },
                  }));
                  void supabase.from("posts").insert({
                    author_id: me,
                    author_name: s.name,
                    trybe: `coach-${me}`,
                    kind: "New live",
                    text: `New live class: ${f.title} · ${when.toLocaleString()}${f.description ? ` — ${f.description}` : ""}`,
                  });
                  setF({
                    title: "",
                    category: "Strength",
                    level: "Beginner",
                    when: "",
                    description: "",
                  });
                  setSeatCapacity("");setFreeClass(false);
                  toast.success("Class scheduled");
                }}
              >
                Schedule class
              </button>
              <button
                className={`btn w-full ${live ? "btn-outline" : "btn-ghost"}`}
                onClick={() => setLive(!live)}
              >
                {live ? "Close classroom" : "Open a scheduled classroom"}
              </button>
            </>
          )}
        </section>
      </div>
      {live && me && (
        <HostRoom key={me} me={me} name={s.name} onLeave={() => setLive(false)} />
      )}
      <p className="text-sm text-muted-foreground">
        Moderate your Trybe (pin and remove posts) on the{" "}
        <Link to="/trybes" className="text-primary">
          Trybes
        </Link>{" "}
        page, and reply to reviews on your profile.
      </p>
    </div>
  );
}

function Payouts() {
  const [st, setSt] = useState<Awaited<
    ReturnType<typeof getPayoutStatus>
  > | null>(null);
  const [busy, setBusy] = useState(false);
  const [unavailable, setUnavailable] = useState(false);
  const [attempt,setAttempt] = useState(0);
  const setupLock = useRef(false);
  const active = useRef(true);
  useEffect(()=>{
    active.current=true;
    return()=>{active.current=false;};
  },[]);
  useEffect(() => {
    let current=true;
    setSt(null);
    setUnavailable(false);
    void getPayoutStatus()
      .then(value=>{if(current)setSt(value);})
      .catch(()=>{if(current)setUnavailable(true);});
    return()=>{current=false;};
  }, [attempt]);
  useEffect(()=>{
    const p = new URLSearchParams(window.location.search).get("payouts");
    if (p === "done")
      toast.success("Bank details saved — we're confirming them with Stripe.");
  },[]);
  if (unavailable)
    return (
      <section className="card p-6">
        <h2 className="text-xl font-bold">Earnings &amp; payouts</h2>
        <p className="text-sm text-muted-foreground" role="alert">
          Your verified earnings could not be loaded. No balance is being reported.
        </p>
        <button type="button" className="btn btn-outline mt-3" onClick={()=>{setUnavailable(false);setAttempt(value=>value+1);}}>Retry earnings report</button>
      </section>
    );
  if (!st) return <p className="card p-6" role="status">Loading verified earnings…</p>;
  const $ = (c: number) => `$${(c / 100).toFixed(2)}`;
  return (
    <section className="card p-6">
      <h2 className="text-xl font-bold">Earnings &amp; payouts</h2>
      <p className="mt-1 text-sm text-muted-foreground">
        All payouts are after card processing fees: 90% of 1-on-1s, 50% of
        live-class tokens, 50% of ad revenue.
      </p>
      <div className="mt-4 divide-y text-sm">
        {(
          [
            ["1-on-1 sessions (90%)", st?.bySource.oneonone ?? 0],
            ["Live tokens (50%)", st?.bySource.live ?? 0],
            ["On-demand ads (50%)", st?.bySource.ads ?? 0],
            ["Programs (approved terms)", st?.bySource.programs ?? 0],
          ] as const
        ).map(([l, c]) => (
          <div key={l} className="flex justify-between py-3">
            <span>{l}</span>
            <span>{$(c)}</span>
          </div>
        ))}
        <div className="flex justify-between py-3 text-muted-foreground">
          <span>Processing fees deducted (before split)</span>
          <span>{$(st?.fees ?? 0)}</span>
        </div>
        <div className="flex justify-between py-3">
          <span>Pending earnings</span>
          <span>{$(st.financial.pendingCents)}</span>
        </div>
        <div className="flex justify-between py-3 font-bold">
          <span>Available for transfer</span>
          <span className="text-primary">{$(st.financial.availableCents)}</span>
        </div>
        <div className="flex justify-between py-3">
          <span>Transferred to Stripe</span>
          <span>{$(st.financial.transferredCents)}</span>
        </div>
        <div className="flex justify-between gap-3 py-3">
          <span>Bank payouts confirmed by Stripe</span>
          <span className="text-right">
            {st.financial.bankPayouts.length
              ? st.financial.bankPayouts
                  .map(({ currency, amount }) => {
                    const format = new Intl.NumberFormat(undefined, {
                      style: "currency",
                      currency: currency.toUpperCase(),
                    });
                    return format.format(
                      amount /
                        10 **
                          (format.resolvedOptions().maximumFractionDigits ?? 2),
                    );
                  })
                  .join(" · ")
              : st.financial.bankPayoutsTracked
                ? "None confirmed"
                : "Awaiting payout history"}
          </span>
        </div>
      </div>
      <p className="mt-3 text-sm text-muted-foreground">Live sponsorship earnings are unavailable while sponsorship settlement is disabled.</p>
      {st?.enabled ? (
        <p className="mt-2 flex items-center gap-2 text-sm text-primary">
          <ShieldCheck className="h-4 w-4" />
          Stripe can receive transfers. Stripe schedules deposits to your bank.
        </p>
      ) : (
        <button
          className="btn btn-primary mt-2"
          disabled={busy}
          onClick={async () => {
            if(setupLock.current)return;
            setupLock.current=true;
            setBusy(true);
            try {
              const r = await startPayoutOnboarding();
              if(!active.current)return;
              if (r.url) window.location.href = r.url;
              else throw new Error("Payout setup did not return a destination.");
            } catch (e) {
              if(active.current)toast.error(
                e instanceof Error ? e.message : "Couldn't start payout setup",
              );
            } finally {
              setupLock.current=false;
              if(active.current)setBusy(false);
            }
          }}
        >
          {busy
            ? "Opening…"
            : st?.linked
              ? "Finish bank setup"
              : "Link your bank for payouts"}
        </button>
      )}
    </section>
  );
}

const toSecs = parseBreaks;

function CalendarTab() {
  const { s, setExtra, uid } = useStore();
  const me = useUserId();
  const [month, setMonth] = useState(() => {
    const d = new Date();
    return new Date(d.getFullYear(), d.getMonth(), 1);
  });
  const [label, setLabel] = useState("");
  const [date, setDate] = useState("");
  const [slot, setSlot] = useState("ALL");
  const [booked, setBooked] = useState<BusyRow[]>([]);
  const blocks = s.extra.trainer.blocks;
  // Whatever is blocked here is what the 1-on-1 booking widget on your profile refuses to sell.
  const publish = (day: string, time: string, source: string) => {
    if (me)
      void supabase
        .from("trainer_busy")
        .upsert({ trainer_id: me, day, time, source })
        .then(() => {});
  };
  const unpublish = (day: string, time: string) => {
    if (me)
      void supabase
        .from("trainer_busy")
        .delete()
        .eq("trainer_id", me)
        .eq("day", day)
        .eq("time", time)
        .then(() => {});
  };
  const loadBooked = () => {
    if (me)
      void supabase
        .from("trainer_busy")
        .select("day, time, source")
        .eq("trainer_id", me)
        .eq("source", "booked")
        .then(({ data }) => setBooked((data ?? []) as BusyRow[]));
  };
  useEffect(() => {
    if (!me) return;
    blocks.forEach((b) =>
      publish(b.date, b.time ?? "ALL", b.kind === "live" ? "live" : "personal"),
    );
    loadBooked();
  }, [me]);
  const oneOnOnes = booked.map((b) => ({
    id: `${b.day}-${b.time}`,
    date: b.day,
    label: b.time === "ALL" ? "1-on-1 booked" : `1-on-1 ${b.time}`,
    kind: "oneonone" as const,
  }));
  const all = [...blocks, ...oneOnOnes];
  const days = new Date(month.getFullYear(), month.getMonth() + 1, 0).getDate();
  const lead = month.getDay();
  const iso = (d: number) =>
    `${month.getFullYear()}-${String(month.getMonth() + 1).padStart(2, "0")}-${String(d).padStart(2, "0")}`;
  const color = {
    live: "bg-primary/20 text-primary",
    oneonone: "bg-accent/20 text-accent",
    personal: "bg-secondary text-muted-foreground",
  };
  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center gap-2">
        <button
          className="btn btn-ghost"
          onClick={() =>
            setMonth(new Date(month.getFullYear(), month.getMonth() - 1, 1))
          }
        >
          ←
        </button>
        <p className="font-display text-xl font-bold">
          {month.toLocaleString("en-US", { month: "long", year: "numeric" })}
        </p>
        <button
          className="btn btn-ghost"
          onClick={() =>
            setMonth(new Date(month.getFullYear(), month.getMonth() + 1, 1))
          }
        >
          →
        </button>
        <div className="ml-auto flex flex-wrap gap-2">
          <input
            type="date"
            className="field w-auto"
            value={date}
            onChange={(e) => setDate(e.target.value)}
          />
          <select
            className="field w-auto"
            value={slot}
            onChange={(e) => setSlot(e.target.value)}
            aria-label="Time to block"
          >
            <option value="ALL">All day</option>
            {TRAINING_TIMES.map((x) => (
              <option key={x} value={x}>
                {x}
              </option>
            ))}
          </select>
          <input
            className="field w-auto"
            placeholder="Personal time (e.g. School pickup)"
            value={label}
            onChange={(e) => setLabel(e.target.value)}
          />
          <button
            className="btn btn-primary"
            disabled={!date}
            onClick={() => {
              const time = slot;
              setExtra((x) => ({
                ...x,
                trainer: {
                  ...x.trainer,
                  blocks: [
                    ...x.trainer.blocks,
                    {
                      id: uid(),
                      date,
                      label: `${label || "Unavailable"}${time === "ALL" ? "" : ` ${time}`}`,
                      kind: "personal",
                      time: time === "ALL" ? undefined : time,
                    },
                  ],
                },
              }));
              publish(date, time, "personal");
              setLabel("");
              toast.success("Blocked — clients can't book 1-on-1s then");
            }}
          >
            Block time
          </button>
          <button className="btn btn-ghost" onClick={loadBooked}>
            Refresh
          </button>
        </div>
      </div>
      <div className="flex gap-3 text-xs">
        <span className={`rounded px-2 py-0.5 ${color.live}`}>Live class</span>
        <span className={`rounded px-2 py-0.5 ${color.oneonone}`}>
          1-on-1 booked by a client
        </span>
        <span className={`rounded px-2 py-0.5 ${color.personal}`}>
          Personal / blocked
        </span>
      </div>
      <p className="text-xs text-muted-foreground">
        Booked 1-on-1s and blocked time both come from your cloud calendar, so a
        client can't pay for a slot you've already taken.
      </p>
      {me &&
        booked.filter(
          (b) =>
            b.time !== "ALL" && b.day >= new Date().toISOString().slice(0, 10),
        ).length > 0 && (
          <div className="card space-y-2 p-4">
            <p className="font-semibold">Upcoming 1-on-1 sessions</p>
            {booked
              .filter(
                (b) =>
                  b.time !== "ALL" &&
                  b.day >= new Date().toISOString().slice(0, 10),
              )
              .sort((a, b) =>
                `${a.day}${a.time}`.localeCompare(`${b.day}${b.time}`),
              )
              .map((b) => (
                <div
                  key={`${b.day}-${b.time}`}
                  className="flex flex-wrap items-center justify-between gap-2 text-sm"
                >
                  <span>
                    {b.day} at {b.time}
                  </span>
                  <SessionJoinButton
                    trainerId={me}
                    date={b.day}
                    time={b.time}
                    title="1-on-1 session"
                    hostName={s.name}
                    isTrainer
                  />
                </div>
              ))}
          </div>
        )}
      <div className="grid grid-cols-7 gap-1 text-xs">
        {["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"].map((d) => (
          <p key={d} className="p-1 text-center text-muted-foreground">
            {d}
          </p>
        ))}
        {Array.from({ length: lead }).map((_, i) => (
          <div key={`l${i}`} />
        ))}
        {Array.from({ length: days }).map((_, i) => {
          const d = i + 1;
          const items = all.filter((b) => b.date === iso(d));
          return (
            <div key={d} className="card min-h-20 p-1.5">
              <p className="font-semibold">{d}</p>
              {items.map((b) => (
                <button
                  key={b.id}
                  title={
                    b.kind === "oneonone"
                      ? "Booked by a client — remove it from the client's side"
                      : "Click to remove"
                  }
                  onClick={() => {
                    if (b.kind === "oneonone") return;
                    const blk = blocks.find((y) => y.id === b.id);
                    setExtra((x) => ({
                      ...x,
                      trainer: {
                        ...x.trainer,
                        blocks: x.trainer.blocks.filter((y) => y.id !== b.id),
                      },
                    }));
                    unpublish(b.date, blk?.time ?? "ALL");
                  }}
                  className={`mt-1 block w-full truncate rounded px-1 text-left ${color[b.kind]}`}
                >
                  {b.label}
                </button>
              ))}
            </div>
          );
        })}
      </div>
    </div>
  );
}

function Uploads() {
  const [ownedVideos,setOwnedVideos]=useState<TrainerVideo[]>([]);
  const me = useUserId();
  const [f, setF] = useState({
    title: "",
    description: "",
    spotify: "",
    category: "Strength",
    level: "Beginner",
    minutes: "",
    breaks: "",
    gear: [] as string[],
    optionalGear: [] as string[],
    friendly: [] as string[],
    goals: [] as string[],
    pregnancySafe: false,
    playlist: "",
    newPl: "",
    breakSecs: 15,
  });

  const breakErr = validateBreaks(toSecs(f.breaks), +f.minutes || 0);
  const [accessScope, setAccessScope] = useState<"public" | "program">(
    "public",
  );
  const [workoutTags, setWorkoutTags] = useState<string[]>([]);
  const [workoutIntensity, setWorkoutIntensity] = useState(""),
    [workoutModifications, setWorkoutModifications] = useState("");
  const [file, setFile] = useState<File | null>(null);
  // Fill duration from the actual video metadata; trainers can correct it.
  useEffect(() => {
    if (!file) return;
    const url = URL.createObjectURL(file);
    const media = document.createElement("video");
    media.preload = "metadata";
    media.onloadedmetadata = () => {
      if (Number.isFinite(media.duration) && media.duration > 0)
        setF((current) => ({
          ...current,
          minutes: String(Math.ceil(media.duration / 60)),
        }));
    };
    media.src = url;
    return () => {
      media.removeAttribute("src");
      URL.revokeObjectURL(url);
    };
  }, [file]);
  const [busy, setBusy] = useState(false);
  const [progress, setProgress] = useState(0);
  const [playlistName, setPlaylistName] = useState("");
  const [playlistBusy, setPlaylistBusy] = useState(false);
  const [libraryRevision,setLibraryRevision]=useState(0);
  const [libraryState,setLibraryState]=useState<"loading"|"error"|"ready">("loading");
  const vids=libraryState==="ready"?ownedVideos.filter(isLaunchWorkout):[];
  const myPlaylists=[...new Set(vids.map(v=>v.playlist).filter((p):p is string=>!!p))];
  const [libraryFilter,setLibraryFilter]=useState("all");
  const visibleVideos=vids.filter(v=>libraryFilter==="all"||v.reviewStatus===libraryFilter||v.accessScope===libraryFilter);
  const activeAccount=useRef(me);
  useEffect(()=>{activeAccount.current=me;return()=>{activeAccount.current=null;};},[me]);
  const uploading=useRef(false);
  useEffect(() => {
    if (!me) return;
    let active=true;
    setLibraryState("loading");
    setOwnedVideos([]);
    supabase
      .from("trainer_videos")
      .select(
        "id,title,category,level,minutes,path,equipment,pregnancy_safe,playlist,review_status,review_note,access_scope",
      )
      .eq("user_id", me)
      .order("created_at",{ascending:false})
      .then(({ data, error }) => {
        if(!active)return;
        if (error || !data) {setLibraryState("error");return;}
        setOwnedVideos(data.map(v=>({...v,pregnancySafe:v.pregnancy_safe,reviewStatus:v.review_status,reviewNote:v.review_note,accessScope:v.access_scope,goals:goalsOf(v)})));
        setLibraryState("ready");
      });
    return()=>{active=false;};
  }, [me,libraryRevision]);
  const youth = useYouthStatus().status;
  const youthLocked = youth === "pending" || youth === "rejected";
  const publish = async () => {
    if (!me || !file || uploading.current || activeAccount.current!==me) return;
    if (
      !Number.isInteger(Number(f.minutes)) ||
      Number(f.minutes) < 1 ||
      Number(f.minutes) > 300
    ) {
      toast.error("Enter a duration from 1 to 300 minutes");
      return;
    }
    if (
      f.spotify &&
      !/^https:\/\/open\.spotify\.com\/playlist\/[A-Za-z0-9]+(?:\?.*)?$/.test(
        f.spotify,
      )
    ) {
      toast.error("Use a Spotify playlist link");
      return;
    }
    if (youthLocked) {
      toast.error(
        "Uploads open once the Tryumph team approves your guardian consent.",
      );
      return;
    }
    if (breakErr) {
      toast.error(breakErr);
      return;
    }
    const playlist = (f.playlist === "__new" ? f.newPl : f.playlist).trim();
    const MAX = 3 * 1024 * 1024 * 1024;
    if (file.size > MAX) {
      toast.error(
        `That file is ${(file.size / 1024 / 1024 / 1024).toFixed(1)} GB — the limit is 3 GB. Re-record in 720p or trim it.`,
      );
      return;
    }
    uploading.current=true;
    setBusy(true);
    setProgress(0);
    let path = "";
    try {
      const { data: session } = await supabase.auth.getSession();
      if (!session.session?.access_token || session.session.user.id!==me || activeAccount.current!==me)
        throw new Error("Please sign in again before uploading");
      const ticketResponse = await fetch("/api/bunny-upload", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${session.session.access_token}`,
        },
        body: JSON.stringify({ title: f.title, accessScope }),
      });
      const ticket = (await ticketResponse.json()) as {
        error?: string;
        videoId?: string;
        libraryId?: string;
        signature?: string;
        expires?: number;
      };
      if (
        !ticketResponse.ok ||
        !ticket.videoId ||
        !ticket.libraryId ||
        !ticket.signature ||
        !ticket.expires
      )
        throw new Error(ticket.error || "Could not start Bunny upload");
      if(activeAccount.current!==me)throw new Error("Account changed before upload.");
      const { Upload } = await import("tus-js-client");
      await new Promise<void>((resolve, reject) => {
        const upload = new Upload(file, {
          endpoint: "https://video.bunnycdn.com/tusupload",
          retryDelays: [0, 1000, 3000, 5000, 10000],
          chunkSize: 8 * 1024 * 1024,
          headers: {
            AuthorizationSignature: ticket.signature!,
            AuthorizationExpire: String(ticket.expires),
            VideoId: ticket.videoId!,
            LibraryId: ticket.libraryId!,
          },
          metadata: { filetype: file.type || "video/mp4", title: file.name },
          onProgress: (sent, total) =>
            setProgress(Math.round((sent / total) * 100)),
          onError: reject,
          onSuccess: () => resolve(),
        });
        upload.start();
      });
      path = `bunny:${ticket.libraryId}:${ticket.videoId}`;
    } catch (error) {
      uploading.current=false;
      setBusy(false);
      toast.error(
        error instanceof Error ? error.message : "Video upload failed",
      );
      return;
    }
    if(activeAccount.current!==me){uploading.current=false;return;}
    try {
    const auth=await supabase.auth.getUser();
    if(auth.error||auth.data.user?.id!==me||activeAccount.current!==me)throw new Error("Account changed; contact support before retrying the upload.");
    const requiredEquipment = f.gear.filter((g) => !f.optionalGear.includes(g));
    const optionalEquipment = f.gear.filter((g) => f.optionalGear.includes(g));
    const equipment = encodeEquipment(requiredEquipment, f.friendly, f.goals);
    const ins = await supabase
      .from("trainer_videos")
      .insert({
        user_id: me,
        access_scope: accessScope,
        title: f.title,
        description: f.description,
        spotify_url: f.spotify || null,
        category: f.category,
        level: f.level,
        path,
        minutes: +f.minutes || 0,
        breaks: toSecs(f.breaks),
        equipment,
        pregnancy_safe: f.pregnancySafe,
        playlist,
        break_seconds: f.breakSecs,
        discovery_tags: workoutTags,
        intensity: workoutIntensity,
        modification_notes: workoutModifications,
        required_equipment: requiredEquipment,
        optional_equipment: optionalEquipment,
      })
      .select("id")
      .single();
    if (ins.error || !ins.data) {
      uploading.current=false;
      setBusy(false);
      toast.error(
        `Video uploaded to Bunny, but publishing failed: ${ins.error?.message || "database error"}. Contact support before retrying to avoid duplicate uploads.`,
      );
      return;
    }
    if(activeAccount.current!==me){uploading.current=false;return;}
    setLibraryRevision(n=>n+1);
    setF({
      ...f,
      title: "",
      description: "",
      spotify: "",
      breaks: "",
      newPl: "",
      goals: [],
      optionalGear: [],
      gear: [],
      playlist,
    });
    setFile(null);
    uploading.current=false;
    setBusy(false);
    toast.success(
      accessScope === "public"
        ? "Video uploaded for review — it will appear publicly after approval."
        : "Protected program video submitted for admin review; it will not enter the public on-demand library.",
    );
    }catch{if(activeAccount.current===me)toast.error("Could not confirm the uploaded video. Contact support before retrying to avoid duplicates.");}
    finally{uploading.current=false;if(activeAccount.current===me)setBusy(false);}
  };
  const playlistLock=useRef(false);
  async function mutateLibrary(run:()=>PromiseLike<{error:unknown;data?:unknown}>,message:string){
    if(!me||activeAccount.current!==me||libraryState!=="ready"||playlistLock.current)return;
    playlistLock.current=true;setPlaylistBusy(true);
    try{
      const auth=await supabase.auth.getUser();
      if(auth.error||auth.data.user?.id!==me||activeAccount.current!==me)throw new Error("Account changed");
      const result=await run();
      if(result.error||!Array.isArray(result.data)||!result.data.length)throw new Error("No owned rows changed");
      if(activeAccount.current===me){setLibraryRevision(n=>n+1);toast.success(message);}
    }catch{if(activeAccount.current===me){toast.error("Could not confirm the workout library change. Refresh and retry.");setLibraryRevision(n=>n+1);}}
    finally{playlistLock.current=false;if(activeAccount.current===me)setPlaylistBusy(false);}
  }
  const assignPlaylist=(video:TrainerVideo,playlist:string)=>mutateLibrary(()=>supabase.from("trainer_videos").update({playlist:playlist.trim()}).eq("id",video.id).eq("user_id",me!).select("id"),"Playlist updated; review status refreshed");
  const renamePlaylist=(oldName:string,newName:string)=>{
    if(!newName.trim()||oldName===newName.trim())return;
    void mutateLibrary(()=>supabase.from("trainer_videos").update({playlist:newName.trim()}).eq("user_id",me!).eq("playlist",oldName).select("id"),"Playlist renamed; review status refreshed");
  };
  const drop=(v:TrainerVideo)=>{
    if(!vids.some(row=>row.id===v.id)||!window.confirm("Remove this exact workout? Content in published programs may prevent removal."))return;
    // Delete only this owned ID. Do not remove provider objects or fall back
    // to a title match; other videos or published programs may reference them.
    void mutateLibrary(()=>supabase.from("trainer_videos").delete().eq("user_id",me!).eq("id",v.id).select("id"),"Workout removed from library");
  };
  return (
    <div className="grid gap-6 lg:grid-cols-2">
      <section className="card space-y-3 p-6">
        <h2 className="text-xl font-bold">Upload a workout</h2>
        <label className="block text-sm">
          Video access
          <select
            className="field"
            value={accessScope}
            onChange={(e) =>
              setAccessScope(e.target.value as "public" | "program")
            }
          >
            <option value="public">Free public on-demand</option>
            <option value="program">Protected program library</option>
          </select>
        </label>
        <p className="text-xs text-muted-foreground">
          Public workouts stay free. Protected videos require a separately
          secured Bunny library and cannot be converted from previously public
          videos.
        </p>
        <p className="text-sm text-muted-foreground">
          Choose your services. Sample workouts are optional; current
          verification and payment eligibility are checked for paid offerings.
        </p>
        {youthLocked && (
          <p className="rounded-lg bg-secondary p-3 text-sm text-warning">
            Youth Ambassador uploads are locked until the Tryumph team approves
            your parent/guardian consent.
          </p>
        )}
        <input
          type="file"
          accept="video/*"
          className="field"
          onChange={(e) => setFile(e.target.files?.[0] ?? null)}
        />
        {busy && (
          <p role="status" className="text-sm text-primary">
            Uploading to Bunny: {progress}%
          </p>
        )}
        <p className="text-xs text-muted-foreground">
          Max 3 GB. A 45-minute class in 720p lands near 1 GB; in 1080p it runs
          2–3 GB. Phone recordings are usually fine.
        </p>
        <input
          className="field"
          placeholder="Title"
          value={f.title}
          onChange={(e) => setF({ ...f, title: e.target.value })}
        />
        <textarea
          className="field"
          placeholder="Workout description"
          maxLength={4000}
          value={f.description}
          onChange={(e) => setF({ ...f, description: e.target.value })}
        />
        <input
          className="field"
          type="url"
          placeholder="Spotify playlist link (optional)"
          value={f.spotify}
          onChange={(e) => setF({ ...f, spotify: e.target.value })}
        />
        <div className="grid grid-cols-3 gap-3">
          <select
            className="field"
            value={f.category}
            onChange={(e) => setF({ ...f, category: e.target.value })}
          >
            {CATEGORIES.map((c) => (
              <option key={c}>{c}</option>
            ))}
          </select>
          <select
            className="field"
            value={f.level}
            onChange={(e) => setF({ ...f, level: e.target.value })}
          >
            {["Beginner", "Intermediate", "Advanced", "Postpartum"].map((c) => (
              <option key={c}>{c}</option>
            ))}
          </select>
          <input
            type="number"
            className="field"
            value={f.minutes}
            onChange={(e) => setF({ ...f, minutes: e.target.value })}
            placeholder="min"
          />
        </div>
        <div className="grid grid-cols-2 gap-3">
          <div className="col-span-2">
            <label className="block">
              Intensity
              <select
                className="field"
                value={workoutIntensity}
                onChange={(e) => setWorkoutIntensity(e.target.value)}
              >
                <option value="">Not assessed</option>
                {["gentle", "moderate", "challenging"].map((v) => (
                  <option key={v}>{v}</option>
                ))}
              </select>
            </label>
            <label className="block">
              Modifications and experience guidance
              <textarea
                className="field"
                maxLength={2000}
                value={workoutModifications}
                onChange={(e) => setWorkoutModifications(e.target.value)}
              />
            </label>{" "}
            <DiscoveryFilters
              value={workoutTags}
              onChange={setWorkoutTags}
              editor
            />
            <MultiDropdown
              label="Fitness goals"
              values={f.goals}
              options={FITNESS_GOALS}
              emptyLabel="Choose goals"
              onChange={(goals) => setF({ ...f, goals })}
            />
          </div>
          <div className="col-span-2 text-sm font-medium">
            Equipment used
            <p className="mt-1 text-xs font-normal text-muted-foreground">
              Select all equipment used. Each selected item can be required or
              optional. No equipment selected means bodyweight/no equipment
              required.
            </p>
            <div className="mt-2 flex flex-wrap gap-2">
              {EQUIPMENT.filter((c) => c !== "No equipment").map((c) => (
                <button
                  type="button"
                  key={c}
                  className={`chip ${f.gear.includes(c) ? "chip-active" : ""}`}
                  onClick={() =>
                    setF({
                      ...f,
                      gear: f.gear.includes(c)
                        ? f.gear.filter((y) => y !== c)
                        : [...f.gear, c],
                      optionalGear: f.optionalGear.filter((y) => y !== c),
                    })
                  }
                >
                  {c}
                </button>
              ))}
            </div>
            {f.gear.map((c) => (
              <div
                key={c}
                className="mt-2 flex items-center justify-between gap-3 text-sm"
              >
                <span>{c}</span>
                <select
                  className="field max-w-36"
                  aria-label={`${c} requirement`}
                  value={f.optionalGear.includes(c) ? "optional" : "required"}
                  onChange={(e) =>
                    setF({
                      ...f,
                      optionalGear:
                        e.target.value === "optional"
                          ? [...f.optionalGear, c]
                          : f.optionalGear.filter((y) => y !== c),
                    })
                  }
                >
                  <option value="required">Required</option>
                  <option value="optional">Optional</option>
                </select>
              </div>
            ))}
            {f.gear.length > 0 &&
              f.gear.every((g) => f.optionalGear.includes(g)) && (
                <p className="mt-2 text-xs text-muted-foreground">
                  No equipment required — all selected equipment is optional.
                </p>
              )}
          </div>
          <div className="col-span-2 text-sm font-medium">
            Good for
            <div className="mt-1 flex flex-wrap gap-2">
              {FRIENDLY.map((c) => (
                <button
                  type="button"
                  key={c}
                  className={`chip ${f.friendly.includes(c) ? "chip-active" : ""}`}
                  onClick={() =>
                    setF({
                      ...f,
                      friendly: f.friendly.includes(c)
                        ? f.friendly.filter((y) => y !== c)
                        : [...f.friendly, c],
                    })
                  }
                >
                  {c}
                </button>
              ))}
            </div>
          </div>
          <label className="text-sm font-medium">
            Playlist
            <select
              className="field mt-1"
              value={f.playlist}
              onChange={(e) => setF({ ...f, playlist: e.target.value })}
            >
              <option value="">None</option>
              {myPlaylists.map((p) => (
                <option key={p}>{p}</option>
              ))}
              <option value="__new">+ New playlist</option>
            </select>
          </label>
        </div>
        {f.playlist === "__new" && (
          <input
            className="field"
            placeholder="New playlist name"
            value={f.newPl}
            onChange={(e) => setF({ ...f, newPl: e.target.value })}
          />
        )}
        <label className="flex items-center gap-2 text-sm">
          <input
            type="checkbox"
            className="accent-primary"
            checked={f.pregnancySafe}
            onChange={(e) => setF({ ...f, pregnancySafe: e.target.checked })}
          />
          Pregnancy / prenatal focus (trainer-labeled; not medical clearance)
        </label>
        <label className="block text-sm font-medium">
          Rest / water breaks
          <input
            className="field mt-1"
            placeholder="e.g. 12:30, 25:00, 38:15"
            value={f.breaks}
            onChange={(e) => setF({ ...f, breaks: e.target.value })}
          />
        </label>
        <div className="flex items-center gap-2 text-sm">
          Break length{" "}
          {BREAK_LENGTHS.map((n) => (
            <button
              key={n}
              type="button"
              className={`chip ${f.breakSecs === n ? "chip-active" : ""}`}
              onClick={() => setF({ ...f, breakSecs: n })}
            >
              {n}s
            </button>
          ))}
        </div>
        {breakErr && f.breaks && (
          <p className="text-sm text-destructive">{breakErr}</p>
        )}
        <p className="text-xs text-muted-foreground">
          Rules: no breaks in the first 3 or last 2 minutes, and at least 5
          minutes apart. Ads only ever play at the moments you mark here — never
          mid-set. Leave blank for an Ad-Free video: no ads will play and no ad
          revenue share is earned from that video. When ads run at your marked
          water breaks, your 50% share is calculated after payment-processing
          fees.
        </p>
        <button
          className="btn btn-primary w-full"
          disabled={!f.title || !file || busy || (!!f.breaks && !!breakErr)}
          onClick={publish}
        >
          {busy ? "Uploading…" : "Upload for review"}
        </button>
      </section>
      <section className="card p-6">
        <h2 className="text-xl font-bold">Your library {libraryState==="ready"?`(${vids.length})`:""}</h2>
        <button type="button" className="btn btn-outline mt-2" onClick={()=>setLibraryRevision(n=>n+1)}>Refresh workout library</button>
        {libraryState==="loading"&&<p role="status">Loading your workout library…</p>}
        {libraryState==="error"&&<p role="alert">Workout library unavailable. Use Refresh workout library to retry.</p>}
        <div className="mt-4 rounded-lg border p-3 space-y-2">
          <h3 className="font-semibold">Organize workout playlists</h3>
          <p className="text-xs text-muted-foreground">
            Create a playlist by entering a name below, then assign your
            existing workouts. You can change a workout's playlist without
            re-uploading it.
          </p>
          <div className="flex gap-2">
            <input
              className="field flex-1"
              placeholder="Playlist name (e.g. 4-Week Beginner Strength)"
              value={playlistName}
              onChange={(e) => setPlaylistName(e.target.value)}
            />
            <button
              type="button"
              className="btn btn-outline"
              onClick={() => {
                if (playlistName.trim()) {
                  setF((old) => ({
                    ...old,
                    playlist: "__new",
                    newPl: playlistName.trim(),
                  }));
                  toast(
                    "Playlist name prepared for your next upload. You can also assign this name below.",
                  );
                }
              }}
            >
              Use for next upload
            </button>
          </div>
          {myPlaylists.map((name) => (
            <div key={name} className="flex items-center gap-2 text-xs">
              <span className="flex-1 truncate">
                {name} ({vids.filter((v) => v.playlist === name).length})
              </span>
              <button
                className="text-primary underline"
                disabled={playlistBusy}
                onClick={() => {
                  const next = window.prompt("Rename playlist", name);
                  if (next) void renamePlaylist(name, next);
                }}
              >
                Rename
              </button>
            </div>
          ))}
        </div>
        {libraryState==="ready"&&vids.length===0&&<p className="mt-3 text-sm text-muted-foreground">No workouts in your library yet. Upload a workout for independent review to get started.</p>}
        {libraryState==="ready"&&<label className="block mt-3">Filter library<select className="field" value={libraryFilter} onChange={e=>setLibraryFilter(e.target.value)}><option value="all">All workouts</option><option value="pending">Pending review</option><option value="approved">Approved</option><option value="rejected">Rejected</option><option value="public">Public scope</option><option value="program">Protected scope</option></select></label>}
        {libraryState==="ready"&&vids.length>0&&!visibleVideos.length&&<p>No workouts match this library filter.</p>}
        <ul className="mt-3 space-y-2 text-sm">
          {libraryState==="ready"&&visibleVideos.map((v) => (
            <li
              key={v.id}
              className="flex flex-wrap items-center justify-between gap-2 rounded-lg bg-secondary px-3 py-2"
            >
              <span>
                {v.title}
                <label className="mt-1 block text-xs">
                  Playlist{" "}
                  <select
                    className="field mt-1 max-w-56"
                    disabled={playlistBusy}
                    value={v.playlist ?? ""}
                    onChange={(e) => void assignPlaylist(v, e.target.value)}
                  >
                    <option value="">None</option>
                    {[
                      ...new Set(
                        [...myPlaylists, playlistName.trim()].filter(Boolean),
                      ),
                    ].map((name) => (
                      <option key={name} value={name}>
                        {name}
                      </option>
                    ))}
                  </select>
                </label>
                {goalsOf(v).length > 0 && (
                  <span className="block text-xs text-muted-foreground">
                    {goalsOf(v).join(" · ")}
                  </span>
                )}
              </span>
              <span className="flex items-center gap-3 text-muted-foreground">
                {v.category} · {v.level} · {v.minutes}m
                <button type="button" disabled={playlistBusy} className="text-destructive" onClick={() => drop(v)}>
                  Remove
                </button>
              </span>
              <div className="basis-full space-y-2">
                <p className="text-xs">Review status: {v.reviewStatus || "Not available"} · {v.accessScope==="program"?"Protected content":"Public scope (subject to approval)"}</p>
                {v.reviewNote && <p className="text-xs break-words">Reviewer feedback: {v.reviewNote}</p>}
                <TrainerWorkoutEditor id={v.id} onSaved={()=>setLibraryRevision(n=>n+1)} />
                <WorkoutFocusEditor id={v.id} onSaved={()=>setLibraryRevision(n=>n+1)} />
              </div>
            </li>
          ))}
        </ul>
      </section>
    </div>
  );
}

function TrainerProfileTab() {
  const { s, setExtra, set } = useStore();
  const me = useUserId();
  const trainer = s.extra.trainer;
  const update = (patch: Partial<typeof trainer>) =>
    setExtra((x) => ({ ...x, trainer: { ...x.trainer, ...patch } }));
  return (
    <section className="card space-y-4 p-6">
      <h2 className="text-xl font-bold">My Trainer Profile</h2>
      <label className="flex items-start gap-2 text-sm">
        <input
          type="checkbox"
          checked={offersPrivateCoaching(trainer)}
          onChange={(e) =>
            update({ services: e.target.checked ? ["coaching"] : [] })
          }
        />
        Offer private one-on-one coaching at my listed rate
      </label>
      <p className="text-xs text-muted-foreground">
        Choose the services that suit you. Coaching is optional; programs,
        memberships, live classes and your free community are managed
        separately. Disabling new bookings preserves existing accepted sessions.
      </p>
      <p className="text-sm text-muted-foreground">
        To upload or change your profile photo, open{" "}
        <Link to="/account" className="text-primary underline">
          Account → Profile photo
        </Link>
        . The same photo is used for your coaching profile.
      </p>
      <p className="text-sm text-muted-foreground">
        Manage your coaching details in one place. Your member account remains
        available for taking classes.
      </p>
      <label className="block text-sm font-medium">
        Display name
        <input
          className="field mt-1 w-full"
          value={s.name}
          onChange={(e) => set((x) => ({ ...x, name: e.target.value }))}
        />
      </label>
      <label className="block text-sm font-medium">
        Trainer bio
        <textarea
          className="field mt-1 w-full"
          rows={5}
          maxLength={2000}
          placeholder="Introduce yourself, your approach and who you help"
          value={trainer.bio}
          onChange={(e) => update({ bio: e.target.value })}
        />
      </label>
      <label className="block text-sm font-medium">
        Years of fitness coaching experience (optional, public and self-reported)
        <input className="field mt-1" type="number" min={0} max={80} step={1} value={trainer.experienceYears??""} onChange={e=>{
          const raw=e.currentTarget.value,n=e.currentTarget.valueAsNumber;
          if(raw==="")update({experienceYears:null});
          else if(Number.isInteger(n)&&n>=0&&n<=80)update({experienceYears:n});
        }} />
        <span className="text-xs text-muted-foreground">Enter completed years, or 0 for less than a year. This does not verify credentials. Leave blank to omit.</span>
      </label>
      <label className="block text-sm font-medium">
        Specialties (comma-separated)
        <input
          className="field mt-1 w-full"
          placeholder="Postpartum strength, low-impact fitness"
          value={trainer.specialties.join(", ")}
          onChange={(e) =>
            update({
              specialties: e.target.value
                .split(",")
                .map((v) => v.trim())
                .filter(Boolean),
            })
          }
        />
      </label>
      <label className="block text-sm font-medium">
        Website
        <input
          className="field mt-1 w-full"
          type="url"
          placeholder="https://yourwebsite.com"
          value={trainer.website ?? ""}
          onChange={(e) => update({ website: e.target.value })}
        />
      </label>
      <label className="block text-sm font-medium">
        Instagram profile
        <input
          className="field mt-1 w-full"
          type="url"
          placeholder="https://instagram.com/yourhandle"
          value={trainer.instagram ?? ""}
          onChange={(e) => update({ instagram: e.target.value })}
        />
      </label>
      <p className="text-xs text-muted-foreground">
        Changes save with your account. Public trainer profile synchronization
        must be verified before inviting trainers.
      </p>
      <Link
        to="/trybes"
        search={{ t: me ? `coach-${me}` : undefined }}
        className="btn btn-outline inline-flex"
      >
        Manage My Trybe
      </Link>
    </section>
  );
}

function StoreTab() {
  return <TrainerStoreManager />;
}

const sampleClients: { name: string; note: string; plan: MealPlan }[] = [
  {
    name: "Jess R.",
    note: "Postpartum 14 weeks · 2 finger DR gap · low impact · breastfeeding",
    plan: {
      Mon: {
        Breakfast: [
          {
            id: "a",
            title: "Overnight Protein Oats",
            kcal: 380,
            protein: 28,
            carbs: 48,
            fat: 9,
          },
        ],
      },
    },
  },
  { name: "Marcus T.", note: "Muscle gain · no dairy", plan: {} },
];

function ClientMenus() {
  const { s } = useStore();
  const me = useUserId();
  const { shares, reload } = useShares(me);
  const clients = shares.filter((x) => x.nutritionist_id === me);
  const [sel, setSel] = useState<string | null>(null);
  const cur = clients.find((c) => c.client_id === sel) ?? clients[0];
  const { menu, save } = useCloudMenu(cur?.client_id ?? null);
  const target = menu?.target ?? { kcal: 2000, protein: 110 };
  return (
    <div className="space-y-4">
      <div className="card flex flex-wrap items-center gap-3 p-4 text-sm">
        <span className="flex-1">
          Clients share their weekly menu with you using your code. Give it to
          them after booking.
        </span>
        <span className="chip chip-active font-mono text-base">
          {me ? shareCode(me) : "…"}
        </span>
        <button
          className="btn btn-ghost"
          onClick={() => {
            if (me) {
              void navigator.clipboard.writeText(shareCode(me));
              toast.success("Code copied");
            }
          }}
        >
          Copy
        </button>
        <button className="btn btn-ghost" onClick={() => void reload()}>
          Refresh
        </button>
      </div>
      {clients.length === 0 ? (
        <p className="card p-8 text-center text-muted-foreground">
          No clients have shared a menu with you yet.
        </p>
      ) : (
        <>
          <div className="flex flex-wrap gap-2">
            {clients.map((x) => (
              <button
                key={x.client_id}
                className={`chip ${cur?.client_id === x.client_id ? "chip-active" : ""}`}
                onClick={() => setSel(x.client_id)}
              >
                {x.client_name}
              </button>
            ))}
          </div>
          <div className="card flex flex-wrap items-center gap-3 p-4 text-sm">
            <span className="flex-1">
              {menu?.approved_by
                ? `Approved by ${menu.approved_by}`
                : "Not approved yet"}
            </span>
            <label>
              Calories
              <input
                type="number"
                className="field ml-2 inline w-24"
                value={target.kcal}
                onChange={(e) =>
                  save({ target: { ...target, kcal: +e.target.value } })
                }
              />
            </label>
            <label>
              Protein
              <input
                type="number"
                className="field ml-2 inline w-20"
                value={target.protein}
                onChange={(e) =>
                  save({ target: { ...target, protein: +e.target.value } })
                }
              />
            </label>
            <button
              className="btn btn-primary"
              onClick={() => {
                save({
                  approved_by: s.name,
                  approved_at: new Date().toISOString(),
                });
                toast.success(
                  `Plan marked Nutritionist Approved for ${cur!.client_name}`,
                );
              }}
            >
              Mark approved
            </button>
          </div>
          <MenuBoard
            plan={menu?.plan ?? {}}
            target={target}
            editor={s.name}
            onChange={(p) => save({ plan: p })}
          />
        </>
      )}
    </div>
  );
}

const LiveRoomLazy = lazy(() => import("@/components/LiveRoom"));
function HostRoom({
  me,
  name,
  onLeave,
}: {
  me: string;
  name: string;
  onLeave: () => void;
}) {
  type ClassChoice = { id: string; title: string; starts_at: string; status: string; minutes: number };
  const [selected, setSelected] = useState<ClassChoice | null>(null);
  const [result, setResult] = useState<ClassChoice[] | "error" | null>(null);
  const [attempt, setAttempt] = useState(0);
  useEffect(() => {
    const request = new AbortController();
    void supabase.rpc("my_open_classrooms", { p_owner: me }).abortSignal(request.signal)
      .then(({ data, error }) => {
        if (!request.signal.aborted)
          setResult(error || !data ? "error" : data.filter(row => liveRoomIsOpen(row, Date.now())));
      }, () => { if (!request.signal.aborted) setResult("error"); });
    return () => request.abort();
  }, [me, attempt]);

  function refresh() {
    setResult(null);
    setAttempt(value => value + 1);
  }

  if (!selected) return (
    <section className="card space-y-3 p-5" aria-label="Eligible scheduled classrooms">
      <h2 className="font-semibold">Open a scheduled classroom</h2>
      {result === null && <p role="status">Checking your scheduled classrooms…</p>}
      {result === "error" && <p role="alert">Could not load scheduled classrooms. Try again.</p>}
      {Array.isArray(result) && (result.length ? (
        <ul className="flex flex-wrap gap-2">
          {result.map(room => <li key={room.id}>
            <button type="button" className="btn btn-outline" onClick={() => {
              if (liveRoomIsOpen(room, Date.now())) setSelected(room);
              else refresh();
            }}>
              Open {room.title}
            </button>
          </li>)}
        </ul>
      ) : <p>No scheduled classroom is in its entry window. You can enter up to {LIVE_ROOM_EARLY_MINUTES} minutes before class.</p>)}
      {result !== null && <button type="button" className="btn btn-outline" onClick={refresh}>Refresh classrooms</button>}
      <button type="button" className="btn btn-ghost" onClick={onLeave}>Close classrooms</button>
    </section>
  );
  return (
    <ClientOnly fallback={null}>
      <Suspense
        fallback={
          <div className="card grid aspect-video place-items-center">
            <p className="text-muted-foreground">Loading the room…</p>
          </div>
        }
      >
        <LiveRoomLazy
          roomId={`live-${selected.id}`}
          title={selected.title}
          hostName={name}
          onLeave={onLeave}
          isHost
        />
      </Suspense>
    </ClientOnly>
  );
}
