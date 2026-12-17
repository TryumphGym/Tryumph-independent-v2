import { TrainerInsuranceEvidence } from "@/components/TrainerInsuranceEvidence";
import { PrivilegedMfaChallenge } from "@/components/PrivilegedMfaChallenge";
import { AdminQueueStatus, type AdminQueueState } from "@/components/AdminQueueStatus";
import { SpotlightAdmin } from "@/components/TryumphSpotlight";
import {
  CreatorResourcesAdmin,
  CreatorPriceBounds,
} from "@/components/CreatorResourcesAdmin";
import { CommunitySafetyAdmin } from "@/components/CommunitySafetyAdmin";
import { CreatorAdmin } from "@/components/CreatorAdmin";
import { ProgramAdmin } from "@/components/ProgramAdmin";
import { createFileRoute } from "@tanstack/react-router";
import { useCallback, useEffect, useRef, useState } from "react";
import { toast } from "sonner";
import { supabase } from "@/integrations/supabase/client";
import { LAUNCH } from "@/lib/launch";
import { useUserId } from "@/lib/community";
import { PageHeader } from "@/components/Avatar";
import { PrivateVideoPreview } from "@/components/PrivateVideoPreview";
import { AdminOperations } from "@/components/AdminOperations";
import { FounderHQ } from "@/components/FounderHQ";
import { HQNavigation, hqSearch, hqTargetSearch } from "@/components/HQNavigation";
import { MemberEducationDesk } from "@/components/MemberEducation";
import { AdminSafetyCenter } from "@/components/AdminSafetyCenter";
import { AdminAnnouncements } from "@/components/AdminAnnouncements";
import { AdminSponsorCampaigns } from "@/components/AdminSponsorCampaigns";
import { AdminLiveSponsorCampaigns } from "@/components/AdminLiveSponsorCampaigns";
import {
  interestLabel,
  referralLabel,
  waitlistCsv,
  type WaitlistEntry,
} from "@/lib/waitlist";

export const Route = createFileRoute("/admin")({
  validateSearch: hqSearch,
  head: () => ({
    meta: [
      { title: "Certification Review — Tryumph Gym Admin" },
      {
        name: "description",
        content: "Review and verify trainer certifications on Tryumph Gym.",
      },
      {
        property: "og:title",
        content: "Certification Review — Tryumph Gym Admin",
      },
      {
        property: "og:description",
        content: "Admin queue for verifying trainer credentials.",
      },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
      { name: "robots", content: "noindex" },
    ],
  }),
  component: Admin,
});

type Row = {
  id: string;
  trainer_name: string;
  name: string;
  credential_id: string;
  expires: string;
  status: string;
  created_at: string;
  note: string;
  document_path: string | null;
  verified_at: string | null;
  verified_by: string | null;
};

const REGISTRIES: [string, string][] = [
  ["USREPS", "https://www.usreps.org/"],
  ["NASM", "https://www.nasm.org/verify-credential"],
  ["ACE", "https://www.acefitness.org/resources/everyone/find-ace-pro/"],
  ["ISSA", "https://www.issaonline.com/verify"],
  ["CDR (dietitian)", "https://www.cdrnet.org/LicensureMap"],
];

function Admin() {
  const me = useUserId();
  return <AdminAccountScope key={me ?? "anonymous"} me={me} />;
}

function AdminAccountScope({ me }: { me: string | null }) {
  const [access, setAccess] = useState<"loading" | "allowed" | "denied" | "error" | "mfa">("loading");
  const [attempt, setAttempt] = useState(0);
  const { section: hqTab, destination } = Route.useSearch();
  const navigate = Route.useNavigate();
  useEffect(() => {
    if (access === "allowed" && destination) document.getElementById(destination)?.focus();
  }, [access, hqTab, destination]);
  const [notes, setNotes] = useState<Record<string, string>>({});
  const [rows, setRows] = useState<Row[]>([]);
  const [reviewVideos, setReviewVideos] = useState<
    {
      id: string;
      user_id: string;
      title: string;
      review_status: string;
      created_at: string;
      intensity: string;
      modification_notes: string;
    }[]
  >([]);
  const [wl, setWl] = useState<WaitlistEntry[]>([]);
  const [youth, setYouth] = useState<
    {
      id: string;
      contributor_name: string;
      contributor_age: number;
      guardian_name: string;
      guardian_email: string;
      guardian_signature: string;
      status: string;
      created_at: string;
    }[]
  >([]);
  type Queue = "videos" | "youth" | "certifications" | "waitlist";
  const [queues, setQueues] = useState<Record<Queue, AdminQueueState>>({
    videos: "loading", youth: "loading", certifications: "loading", waitlist: "loading",
  });
  const loadRevision = useRef(0);
  const load = useCallback(() => {
    const revision = ++loadRevision.current;
    async function read<T>(queue: Queue, query: PromiseLike<{ data: T | null; error: unknown }>, save: (rows: T) => void) {
      setQueues((current) => ({ ...current, [queue]: "loading" }));
      try {
        const result = await query;
        if (loadRevision.current !== revision) return;
        if (result.error || result.data === null) throw new Error("Queue unavailable");
        save(result.data);
        setQueues((current) => ({ ...current, [queue]: "ready" }));
      } catch {
        if (loadRevision.current !== revision) return;
        setQueues((current) => ({ ...current, [queue]: "error" }));
      }
    }
    if (hqTab === "reviews") {
      void read("videos", supabase.from("trainer_videos")
        .select("id,user_id,title,review_status,created_at,intensity,modification_notes")
        .eq("review_status", "pending")
        .order("created_at", { ascending: false }).limit(100), setReviewVideos);
      void read("certifications", supabase.from("certifications")
        .select("*").order("created_at", { ascending: false }), setRows);
      if (LAUNCH.youth) void read("youth", supabase.from("youth_consents")
        .select("*").order("created_at", { ascending: false }), setYouth);
    }
    if (hqTab === "growth") {
      void read("waitlist", supabase.from("waitlist_entries")
        .select("email,role,created_at,heard_from,live_class_interest,notify_new_coaches")
        .order("created_at", { ascending: false }), setWl);
    }
  }, [hqTab]);

  useEffect(() => {
    if (access === "allowed") load();
    return () => { loadRevision.current += 1; };
  }, [access, load]);
  const reviewVideo = async (id: string, status: "approved" | "rejected") => {
    const { error } = await supabase.rpc("review_trainer_video", {
      p_video_id: id,
      p_status: status,
      p_note: notes[id] ?? "",
    });
    if (error) toast.error(error.message);
    else {
      toast.success(`Video ${status}`);
      void load();
    }
  };
  const exportWl = () => {
    const csv = waitlistCsv(wl);
    const a = document.createElement("a");
    const url = URL.createObjectURL(
      new Blob([csv], { type: "text/csv;charset=utf-8" }),
    );
    a.href = url;
    a.download = "tryumph-waitlist.csv";
    a.click();
    URL.revokeObjectURL(url);
  };
  useEffect(() => {
    if (!me) {
      setAccess("denied");
      return;
    }
    let current = true;
    void supabase
      .rpc("has_role", { _user_id: me, _role: "admin" })
      .then(async ({ data, error }) => {
        if (!current) return;
        if (error) { setAccess("error"); return; }
        if (data === true) { setAccess("allowed"); return; }
        try {
          const challenge = await supabase.rpc("privileged_mfa_required");
          if (!current) return;
          if (challenge.error) { setAccess("error"); return; }
          setAccess(challenge.data === true ? "mfa" : "denied");
        } catch {
          if (current) setAccess("error");
        }
      }, () => { if (current) setAccess("error"); });
    return () => {
      current = false;
    };
  }, [me, attempt]);
  const openDocument = async (path: string) => {
    if (!path || !path.includes("/")) {
      toast.error("No document attached");
      return;
    }
    const { data, error } = await supabase.storage
      .from("trainer-certificates")
      .createSignedUrl(path, 60);
    if (error || !data?.signedUrl) {
      toast.error("Could not access private document");
      return;
    }
    window.open(data.signedUrl, "_blank", "noopener,noreferrer");
  };
  const decide = async (id: string, status: "verified" | "rejected") => {
    const { data: auth } = await supabase.auth.getUser();
    if (!auth.user) {
      toast.error("Sign in to review certifications");
      return;
    }
    const { error } = await supabase
      .from("certifications")
      .update({
        status,
        verified_at: status === "verified" ? new Date().toISOString() : null,
        verified_by: status === "verified" ? auth.user.id : null,
        note: notes[id] ?? "",
      })
      .eq("id", id);
    if (error) toast.error("Couldn't update");
    else {
      toast.success(status === "verified" ? "Verified" : "Rejected");
      load();
    }
  };
  const decideYouth = async (id: string, status: "approved" | "rejected") => {
    const { error } = await supabase
      .from("youth_consents")
      .update({ status })
      .eq("id", id);
    if (error) toast.error("Couldn't update");
    else {
      toast.success(
        status === "approved" ? "Youth Ambassador approved" : "Rejected",
      );
      load();
    }
  };
  if (access === "loading") return <p role="status" className="text-muted-foreground">Checking admin access…</p>;
  if (access === "error") return (
    <section className="card space-y-3 p-5">
      <p role="alert">Admin access could not be verified.</p>
      <button type="button" className="btn btn-outline" onClick={() => {
        setAccess("loading");
        setAttempt((value) => value + 1);
      }}>Retry access check</button>
    </section>
  );
  if (access === "mfa" && me) return (
    <PrivilegedMfaChallenge key={me} owner={me} onVerified={() => {
      setAccess("loading");
      setAttempt(value => value + 1);
    }} />
  );
  if (access !== "allowed")
    return (
      <div className="card mx-auto max-w-lg p-8 text-center">
        <h1 className="text-2xl font-bold">Admins only</h1>
        <p className="mt-2 text-muted-foreground">
          This page is for the Tryumph team.
        </p>
      </div>
    );
  const pending = rows.filter((r) => r.status === "pending");
  const pendingVideos = reviewVideos.filter((video) => video.review_status === "pending");
  return (
    <HQNavigation active={hqTab} onSelect={(section) => void navigate({ search: { section } })}>
      {hqTab === "overview" && me && <FounderHQ owner={me} onOpenSection={(destination) => {
        const search = hqTargetSearch(destination);
        if (search) void navigate({ search });
      }} />}
      {hqTab === "growth" && (
      <section className="card space-y-3 p-5">
        <div className="flex flex-wrap items-center gap-4">
          <div className="flex-1">
            <h2 className="text-xl font-bold">Waitlist{queues.waitlist === "ready" ? `: ${wl.length}` : ""}</h2>
            <p className="text-sm text-muted-foreground">
              {queues.waitlist === "ready" && <>
                {wl.filter((r) => r.role === "parent").length} parents ·{" "}
                {wl.filter((r) => r.role === "coach").length} coaches
              </>}
            </p>
          </div>
          <button
            className="btn btn-ghost"
            onClick={exportWl}
            disabled={queues.waitlist !== "ready" || !wl.length}
          >
            Download list
          </button>
        </div>
        <AdminQueueStatus state={queues.waitlist} label="waitlist" retry={load}>
        {wl.length === 0 ? (
          <p className="text-sm text-muted-foreground">
            No sign-ups yet. They'll appear here as soon as someone joins from
            the home page.
          </p>
        ) : (
          <div className="max-h-80 divide-y divide-border overflow-y-auto">
            {wl.map((r) => (
              <div
                key={r.email}
                className="flex flex-wrap items-center gap-3 py-2 text-sm"
              >
                <span className="min-w-0 flex-1 break-all font-medium">
                  {r.email}
                </span>
                <span className="chip">
                  {r.role === "coach" ? "Coach" : "Parent"}
                </span>
                <span className="text-muted-foreground">
                  {new Date(r.created_at).toLocaleDateString()}
                </span>
                <div className="w-full text-xs text-muted-foreground">
                  Heard from: {referralLabel(r.heard_from)} · $5 live class:{" "}
                  {interestLabel(r.live_class_interest)} · New-coach emails:{" "}
                  {r.notify_new_coaches ? "Yes" : "No"}
                </div>
              </div>
            ))}
          </div>
        )}
        </AdminQueueStatus>
      </section>
      )}
      {hqTab === "growth" && (
        <>
          <details className="card min-w-0 space-y-3 p-4">
            <summary className="cursor-pointer font-semibold">Manage sponsor campaigns</summary>
            {me && <AdminSponsorCampaigns key={`creative-sponsors:${me}`} owner={me} />}
            {me && <AdminLiveSponsorCampaigns key={`live-sponsors:${me}`} owner={me} />}
          </details>
        </>
      )}
      {hqTab === "operations" && <div id="hq-operations" tabIndex={-1} className="scroll-mt-24" aria-label="Payments and operations">{me && <AdminOperations owner={me} />}</div>}
      {hqTab === "growth" && me && <details className="card min-w-0 space-y-3 p-4">
        <summary className="cursor-pointer font-semibold">Publish an announcement</summary>
        <AdminAnnouncements key={me} owner={me} />
      </details>}
      {hqTab === "safety" && <div id="hq-safety" tabIndex={-1} className="scroll-mt-24" aria-label="Safety reports"><AdminSafetyCenter /></div>}
      {hqTab === "creators" && me && <><ProgramAdmin owner={me} /><CreatorAdmin owner={me} /><details className="card min-w-0 space-y-3 p-4">
        <summary className="cursor-pointer font-semibold">Manage creator resources</summary>
        <CreatorResourcesAdmin key={me} owner={me} />
      </details><CreatorPriceBounds key={me} owner={me} /></>}
      {hqTab === "growth" && <details className="card min-w-0 space-y-3 p-4">
        <summary className="cursor-pointer font-semibold">Manage Spotlight drafts</summary>
        <SpotlightAdmin />
      </details>}
      {hqTab === "safety" && <CommunitySafetyAdmin />}
      {hqTab === "reviews" && me && <TrainerInsuranceEvidence owner={me} review />}
      {hqTab === "reviews" && me && <MemberEducationDesk key={me} userId={me} editorView />}
      {hqTab === "reviews" && LAUNCH.youth && (
        <section className="card space-y-3 p-5">
          <div>
            <h2 className="text-xl font-bold">Youth contributor approvals</h2>
            <p className="text-sm text-muted-foreground">
              {queues.youth === "ready" && `${youth.filter((y) => y.status === "pending").length} waiting.`}
              Confirm the guardian by email before approving.
            </p>
          </div>
          <AdminQueueStatus state={queues.youth} label="youth applications" retry={load}>
          {youth.length === 0 ? (
            <p className="text-sm text-muted-foreground">
              No youth applications yet.
            </p>
          ) : (
            youth.map((y) => (
              <div
                key={y.id}
                className="flex flex-wrap items-center gap-3 rounded-lg bg-secondary p-3 text-sm"
              >
                <div className="flex-1">
                  <p className="font-semibold">
                    {y.contributor_name}, age {y.contributor_age}
                  </p>
                  <p className="text-muted-foreground">
                    Guardian: {y.guardian_name} ·{" "}
                    <a
                      className="text-primary underline"
                      href={`mailto:${y.guardian_email}`}
                    >
                      {y.guardian_email}
                    </a>{" "}
                    · signed "{y.guardian_signature}" ·{" "}
                    {new Date(y.created_at).toLocaleDateString()}
                  </p>
                </div>
                <span className="chip">{y.status}</span>
                {y.status === "pending" && (
                  <>
                    <button
                      className="btn btn-primary"
                      onClick={() => decideYouth(y.id, "approved")}
                    >
                      Approve
                    </button>
                    <button
                      className="btn btn-ghost"
                      onClick={() => decideYouth(y.id, "rejected")}
                    >
                      Reject
                    </button>
                  </>
                )}
              </div>
            ))
          )}
          </AdminQueueStatus>
        </section>
      )}
      {hqTab === "reviews" && (
      <section id="hq-videos" tabIndex={-1} className="card scroll-mt-24 space-y-3 p-5" aria-label="Workout video approvals">
        <h2 className="text-xl font-bold">Video approval queue</h2>
        <p className="text-sm text-muted-foreground">
          Review the video in Bunny's private dashboard before approving. Do not
          approve until trainer credentials are verified. Public playback is
          blocked until approved.
        </p>
        <AdminQueueStatus state={queues.videos} label="video approvals" retry={load}>
        {!pendingVideos.length && <p>No videos are waiting for review.</p>}
        {pendingVideos.map((v) => (
          <article key={v.id} className="min-w-0 space-y-2 border-b border-border py-3 text-sm [overflow-wrap:anywhere]">
            <h3 className="font-semibold">{v.title}</h3>
            <p className="text-xs text-muted-foreground">Trainer {v.user_id}</p>
            {v.intensity && <p>Trainer-reported intensity: {v.intensity}</p>}
            <details className="space-y-3">
              <summary className="cursor-pointer font-medium">Review workout video</summary>
              {v.modification_notes && (
                <p className="whitespace-pre-wrap">
                  <strong>Workout modifications</strong>{" "}{v.modification_notes}
                </p>
              )}
              <PrivateVideoPreview id={v.id} />
              <label className="block">
                Review notes
                <textarea
                  className="field"
                  value={notes[v.id] ?? ""}
                  onChange={(e) => setNotes((old) => ({ ...old, [v.id]: e.target.value }))}
                />
              </label>
              <div className="flex flex-wrap gap-2">
                <button type="button" className="btn btn-primary" onClick={() => void reviewVideo(v.id, "approved")}>
                  Approve
                </button>
                <button type="button" className="btn btn-ghost" onClick={() => void reviewVideo(v.id, "rejected")}>
                  Reject
                </button>
              </div>
            </details>
          </article>
        ))}
        </AdminQueueStatus>
      </section>
      )}
      {hqTab === "reviews" && (<>
      <div id="hq-certifications" tabIndex={-1} className="scroll-mt-24" aria-label="Certification review">
      <PageHeader
        eyebrow="Admin"
        title="Certification review"
        sub={queues.certifications === "ready" ? `${pending.length} waiting for review` : "Trainer credential applications"}
      />
      </div>
      <AdminQueueStatus state={queues.certifications} label="certifications" retry={load}>
      <div className="space-y-3">
        {rows.map((r) => (
          <article key={r.id} className="card min-w-0 space-y-3 p-4 [overflow-wrap:anywhere]">
            <div className="flex flex-wrap items-start justify-between gap-2">
              <div className="min-w-0">
                <h3 className="font-semibold">{r.trainer_name || "Trainer"} — {r.name}</h3>
                <p className="text-sm text-muted-foreground">
                  ID {r.credential_id || "—"} · expires {r.expires || "—"}
                </p>
              </div>
              <span className="chip">{r.status}</span>
            </div>
            <details className="space-y-3">
              <summary className="cursor-pointer font-medium">Review credential</summary>
              <div className="flex flex-wrap gap-2 text-xs">
                <span className="text-muted-foreground">Check registry:</span>
                {REGISTRIES.map(([label, url]) => (
                  <a key={label} href={url} target="_blank" rel="noreferrer" className="chip hover:text-primary">
                    {label}
                  </a>
                ))}
              </div>
              {(r.document_path || (r.note.includes("/") ? r.note : "")) && (
                <button type="button" className="btn btn-ghost" onClick={() => void openDocument(r.document_path || r.note)}>
                  View document
                </button>
              )}
              {r.status === "pending" && (
                <>
                  <label className="block">
                    Credential review notes
                    <textarea
                      className="field"
                      value={notes[r.id] ?? ""}
                      onChange={(e) => setNotes((old) => ({ ...old, [r.id]: e.target.value }))}
                    />
                  </label>
                  <div className="flex flex-wrap gap-2">
                    <button type="button" className="btn btn-primary" onClick={() => void decide(r.id, "verified")}>
                      Verify
                    </button>
                    <button type="button" className="btn btn-ghost" onClick={() => void decide(r.id, "rejected")}>
                      Reject
                    </button>
                  </div>
                </>
              )}
            </details>
          </article>
        ))}
        {rows.length === 0 && (
          <p className="text-muted-foreground">
            No certifications submitted yet.
          </p>
        )}
      </div>
      </AdminQueueStatus>
      </>)}
    </HQNavigation>
  );
}
