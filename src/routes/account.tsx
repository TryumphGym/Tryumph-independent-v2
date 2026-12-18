import { fitnessLabel } from "@/lib/discovery";
import { WorkspaceJumpNav } from "@/components/WorkspaceJumpNav";
import { AccountRecordsExport } from "@/components/AccountRecordsExport";
import {MemberAcquisitionSource} from "@/components/MemberAcquisitionSource";
import { MemberTrybeVisibility } from "@/components/MemberTrybeVisibility";
import { MemberBiographyEditor } from "@/components/MemberBiography";
import { AccountDeletionRequest } from "@/components/AccountDeletionRequest";
import { MemberFitnessDataExport } from "@/components/MemberFitnessDataExport";
import { MemberProgressPhotos } from "@/components/MemberProgressPhotos";
import { MemberCoreObservations } from "@/components/MemberCoreObservations";
import { CoachingFeedbackInbox } from "@/components/CoachingFeedback";
import { MembershipCoachingInbox } from "@/components/MembershipCoaching";
import { MemberProgressHistory } from "@/components/MemberProgressHistory";
import { MemberFitnessGoals } from "@/components/MemberFitnessGoals";
import { MemberEducation, MemberEducationDesk } from "@/components/MemberEducation";
import { MemberMatchingPreferences } from "@/components/MemberMatchingPreferences";
import { MemberPlatformActivity } from "@/components/MemberPlatformActivity";
import { MemberAchievementSharing } from "@/components/MemberAchievementSharing";
import { MemberEarnedTryumphs } from "@/components/MemberEarnedTryumphs";
import { MemberAccountability } from "@/components/MemberAccountability";
import { MemberFitnessCalendar } from "@/components/MemberFitnessCalendar";
import { authenticatedExperience } from "@/lib/experience";
import { useUserId } from "@/lib/community";
import { MemberSubscriptions } from "@/components/CreatorMembership";
import { Link as ProgramLink } from "@tanstack/react-router";
import { MemberSessions } from "@/components/MemberSessions";
import { CoachingRelationships } from "@/components/CoachingRelationships";
import { TrainerMessages } from "@/components/TrainerMessages";
import { ActiveMilestones } from "@/components/ActiveMilestones";
import { AccountNoticeCenter } from "@/components/AccountNoticeCenter";
import { NotificationPreferences } from "@/components/NotificationPreferences";
import { cancelPrivateSession } from "@/lib/session-management.functions";
import {
  credentialLabel,
  hasVerifiedCpr,
  type CredentialRecord,
} from "@/lib/cpr";
import { createFileRoute, Link, useNavigate } from "@tanstack/react-router";
import { useEffect, useRef, useState } from "react";
import { toast } from "sonner";
import { useStore } from "@/lib/store";
import { Avatar, PageHeader } from "@/components/Avatar";
import { supabase } from "@/integrations/supabase/client";
import { GearPicker } from "@/components/GearPicker";
import { SessionJoinButton } from "@/components/SessionJoin";
import { FITNESS_GOALS } from "@/lib/fitness-goals";
import { MultiDropdown } from "@/components/WorkoutFilters";
import {
  useUnits,
  UnitToggle,
  HeightInput,
  WeightInput,
  weightLabel,
  fromDisplayWeight,
  fmtWeight,
} from "@/components/Units";

export const Route = createFileRoute("/account")({
  head: () => ({
    meta: [
      { title: "Your Account — Tryumph Gym" },
      {
        name: "description",
        content:
          "Free account with health baseline, BMI and postpartum / diastasis recti tracking.",
      },
      { property: "og:title", content: "Your Account — Tryumph Gym" },
      {
        property: "og:description",
        content: "Track your health baseline for free.",
      },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary_large_image" },
    ],
  }),
  component: Account,
});

function Account() {
  const { s, set, signIn, signOut, profileStatus, retryProfile } = useStore();
  const authenticatedId = useUserId();
  const navigate = useNavigate();
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [mode, setMode] = useState<"signup" | "signin" | "forgot" | "reset">(
    "signup",
  );
  const [newPassword, setNewPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [googleCallbackFailed, setGoogleCallbackFailed] = useState(false);
  const [recovery, setRecovery] = useState<{ owner: string; accessToken: string } | null>(null);
  useEffect(() => {
    const {
      data: { subscription },
    } = supabase.auth.onAuthStateChange((event, session) => {
      if (event === "PASSWORD_RECOVERY" && session?.user.id && session.access_token) {
        setRecovery({ owner: session.user.id, accessToken: session.access_token });
        setMode("reset");
      } else if (event === "SIGNED_OUT" || event === "SIGNED_IN" || event === "TOKEN_REFRESHED") {
        setRecovery((current) =>
          current?.accessToken === session?.access_token ? current : null);
      }
    });
    if (
      typeof window !== "undefined" &&
      (new URLSearchParams(window.location.hash.slice(1)).get("type") ===
        "recovery" ||
        new URLSearchParams(window.location.search).get("type") === "recovery")
    )
      setMode("reset");
    else {
      const params = new URLSearchParams(window.location.search);
      const fragment = new URLSearchParams(window.location.hash.slice(1));
      if (params.has("error") || fragment.has("error")) {
        setGoogleCallbackFailed(true);
        setMode("signin");
        window.history.replaceState(window.history.state, "", "/account");
      }
    }
    return () => subscription.unsubscribe();
  }, []);
  const sendReset = async () => {
    if (!email.trim()) return void toast.error("Enter your email address.");
    setBusy(true);
    try {
      const { error } = await supabase.auth.resetPasswordForEmail(
        email.trim(),
        { redirectTo: `${window.location.origin}/account` },
      );
      if (error) throw error;
      toast.success(
        "If an account exists for that email, a password reset link will arrive shortly.",
      );
      setMode("signin");
    } catch (e) {
      toast.error(
        e instanceof Error ? e.message : "Could not send reset email.",
      );
    } finally {
      setBusy(false);
    }
  };
  const saveNewPassword = async () => {
    if (!recovery) return void toast.error("Open your password reset email to continue.");
    if (newPassword.length < 8)
      return void toast.error("Use at least 8 characters.");
    if (newPassword !== confirmPassword)
      return void toast.error("Passwords do not match.");
    setBusy(true);
    try {
      const active = await supabase.auth.getSession();
      if (active.error || active.data.session?.user.id !== recovery.owner ||
          active.data.session.access_token !== recovery.accessToken) {
        setRecovery(null);
        throw new Error("Your reset session changed. Request a new password reset link.");
      }
      const { error } = await supabase.auth.updateUser({
        password: newPassword,
      });
      if (error) throw error;
      toast.success("Password updated. You can now sign in.");
      await supabase.auth.signOut();
      setRecovery(null);
      setNewPassword("");
      setConfirmPassword("");
      setMode("signin");
      window.history.replaceState(window.history.state, "", "/account");
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Could not reset password.");
    } finally {
      setBusy(false);
    }
  };
  const [busy, setBusy] = useState(false);
  const [role, setRole] = useState<"member" | "trainer">("member");
  const [adultConfirmed, setAdultConfirmed] = useState(false);

  const handleEmailAuth = async () => {
    setBusy(true);
    try {
      if (mode === "signup") {
        if (!adultConfirmed) throw new Error("Confirm you are 18 or older to create an account.");
        const { data, error } = await supabase.auth.signUp({
          email: email.trim(),
          password,
          options: {
            emailRedirectTo: `${window.location.origin}/welcome`,
            data: { name: name.trim(), requested_role: role, adult_confirmed: true },
          },
        });
        if (error) throw error;
        if (data.session) {
          signIn(name.trim(), role);
          navigate({ to: "/welcome" });
        } else {
          toast.success(
            "Check your email to confirm your account, then sign in.",
          );
          setMode("signin");
        }
      } else {
        const { error } = await supabase.auth.signInWithPassword({
          email: email.trim(),
          password,
        });
        if (error) throw error;
        const experience = await authenticatedExperience();
        sessionStorage.removeItem(`tryumph-experience:${experience.userId}`);
        await navigate({ to: experience.landing });
        toast.success("Welcome back!");
      }
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Something went wrong");
    } finally {
      setBusy(false);
    }
  };

  if (authenticatedId && mode !== "reset" && (!s.signedIn || s.accountId !== authenticatedId)) {
    return <section className="card mx-auto max-w-lg space-y-4 p-8" aria-label="Account">
      <h1 className="text-2xl font-bold">Your account</h1>
      {profileStatus === "error" ? <>
        <p role="alert">Could not load your account. Please try again.</p>
        <div className="flex flex-wrap gap-2">
          <button type="button" className="btn btn-primary" onClick={retryProfile}>Retry account</button>
          <button type="button" className="btn btn-outline" onClick={signOut}>Sign out</button>
        </div>
      </> : <p role="status">Loading your account…</p>}
    </section>;
  }

  if (!s.signedIn || mode === "reset") {
    const isSignup = mode === "signup";
    if (mode === "forgot" || mode === "reset")
      return (
        <div className="mx-auto max-w-md">
          <PageHeader
            eyebrow="Account security"
            title={
              mode === "forgot" ? "Forgot password?" : "Set a new password"
            }
            sub={
              mode === "forgot"
                ? "Enter your email and we'll send a reset link."
                : "Choose a new password to secure your account."
            }
          />
          <div className="card space-y-4 p-6">
            {mode === "forgot" ? (
              <form
                className="space-y-4"
                onSubmit={(e) => {
                  e.preventDefault();
                  void sendReset();
                }}
              >
                <input
                  className="field"
                  type="email"
                  autoComplete="email"
                  required
                  aria-label="Email address"
                  placeholder="Email address"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                />
                <button
                  className="btn btn-primary w-full"
                  type="submit"
                  disabled={busy}
                >
                  {busy ? "Sending…" : "Send reset link"}
                </button>
              </form>
            ) : (
              <form
                className="space-y-4"
                onSubmit={(e) => {
                  e.preventDefault();
                  void saveNewPassword();
                }}
              >
                {!recovery && <p role="status" className="text-sm text-muted-foreground">
                  Open the password reset link from your email before updating your password.
                </p>}
                <input
                  className="field"
                  type="password"
                  autoComplete="new-password"
                  required
                  minLength={8}
                  aria-label="New password"
                  placeholder="New password (8+ characters)"
                  value={newPassword}
                  onChange={(e) => setNewPassword(e.target.value)}
                />
                <input
                  className="field"
                  type="password"
                  autoComplete="new-password"
                  required
                  aria-label="Confirm new password"
                  placeholder="Confirm new password"
                  value={confirmPassword}
                  onChange={(e) => setConfirmPassword(e.target.value)}
                />
                <button
                  className="btn btn-primary w-full"
                  type="submit"
                  disabled={busy || !recovery}
                >
                  {busy ? "Saving…" : "Update password"}
                </button>
              </form>
            )}
            <button
              type="button"
              className="w-full text-center text-sm text-primary"
              onClick={() => {
                setRecovery(null);
                setNewPassword("");
                setConfirmPassword("");
                setMode("signin");
                if (mode === "reset") window.history.replaceState(window.history.state, "", "/account");
              }}
            >
              Back to sign in
            </button>
          </div>
        </div>
      );
    const canSubmit = isSignup
      ? Boolean(name.trim() && email.trim() && password.length >= 6 && adultConfirmed)
      : Boolean(email.trim() && password.length >= 1);
    return (
      <div className="mx-auto max-w-md">
        <PageHeader
          eyebrow={isSignup ? "Free forever" : "Welcome back"}
          title={isSignup ? "Create your account" : "Sign in"}
          sub={
            isSignup
              ? "Track your progress, join lives and post in Trybes."
              : "Pick up where you left off — your streak, wallet and Trybes."
          }
        />
        <div className="card overflow-hidden">
          <div className={`h-1.5 ${isSignup ? "bg-brand" : "bg-accent"}`} />
          <div className="auth-tabs">
            {(["signup", "signin"] as const).map((m) => (
              <button
                key={m}
                type="button"
                className={`auth-tab ${mode === m ? "auth-tab-active" : ""}`}
                onClick={() => setMode(m)}
              >
                {m === "signup" ? "Create account" : "Sign in"}
              </button>
            ))}
          </div>
          <form
            className="space-y-4 p-6"
            onSubmit={(e) => {
              e.preventDefault();
              if (canSubmit) handleEmailAuth();
            }}
          >
            {isSignup && (
              <label className="flex items-start gap-2 text-sm">
                <input type="checkbox" checked={adultConfirmed} required
                  onChange={event => setAdultConfirmed(event.currentTarget.checked)} />
                I confirm that I am 18 or older.
              </label>
            )}
            {!isSignup && <>
            {googleCallbackFailed && <p role="alert" className="text-sm">
              Sign-in couldn’t finish. When using Google for the first time, create and confirm an account with the same email first.
            </p>}
            <button
              type="button"
              className="btn btn-outline w-full"
              disabled={busy}
              onClick={async () => {
                setBusy(true);
                setGoogleCallbackFailed(false);
                try {
                  const { error } = await supabase.auth.signInWithOAuth({
                    provider: "google",
                    options: { redirectTo: window.location.origin + "/account" },
                  });
                  if (error) setGoogleCallbackFailed(true);
                } catch {
                  setGoogleCallbackFailed(true);
                } finally {
                  setBusy(false);
                }
              }}
            >
              Continue with Google
            </button>
            <div className="flex items-center gap-3 text-xs text-muted-foreground">
              <span className="h-px flex-1 bg-border" />
              or your password
              <span className="h-px flex-1 bg-border" />
            </div>
            </>}
            {isSignup && <p className="text-sm text-muted-foreground">
              Create and confirm your account by email. You can then use Google to sign in with the same verified email address.
            </p>}
            {isSignup && (
              <input
                className="field"
                aria-label="Your name"
                placeholder="Your name"
                value={name}
                onChange={(e) => setName(e.target.value)}
              />
            )}
            <input
              className="field"
              type="email"
              aria-label="Email"
              placeholder="Email"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
            />
            <input
              className="field"
              type="password"
              aria-label="Password"
              placeholder={isSignup ? "Password (6+ characters)" : "Password"}
              value={password}
              onChange={(e) => setPassword(e.target.value)}
            />
            {isSignup && (
              <div className="flex gap-2">
                {(["member", "trainer"] as const).map((r) => (
                  <button
                    type="button"
                    key={r}
                    className={`chip flex-1 ${role === r ? "chip-active" : ""}`}
                    aria-pressed={role === r}
                    onClick={() => setRole(r)}
                  >
                    {r === "member" ? "Member" : "Trainer"}
                  </button>
                ))}
              </div>
            )}
            <button
              type="submit"
              className="btn btn-primary w-full"
              disabled={busy || !canSubmit}
            >
              {busy ? "One moment…" : isSignup ? "Create account" : "Sign in"}
            </button>
            {!isSignup && (
              <button
                type="button"
                className="w-full text-right text-sm text-primary"
                onClick={() => setMode("forgot")}
              >
                Forgot password?
              </button>
            )}
            <button
              type="button"
              className="w-full text-center text-sm text-primary"
              onClick={() => setMode(isSignup ? "signin" : "signup")}
            >
              {isSignup
                ? "Already have an account? Sign in"
                : "New here? Create an account"}
            </button>
            <p className="text-xs text-muted-foreground">
              {isSignup
                ? "Your account is saved securely online — sign in from any device."
                : "Use the same email and password you signed up with."}
            </p>
          </form>
        </div>
      </div>
    );
  }

  if (!s.accountId || authenticatedId !== s.accountId) {
    return <p role="status">Loading your account…</p>;
  }
  return <SignedInAccount key={s.accountId} />;
}

const NEED_OPTS = [
  "Low impact",
  "Knee friendly",
  "Postpartum",
  "Diastasis recti safe",
  "Pregnant",
  "Back care",
  "Joint mobility",
  "No equipment",
];
const tog = (a: string[], v: string) =>
  a.includes(v) ? a.filter((x) => x !== v) : [...a, v];

function SignedInAccount() {
  const { s, set, saveProfile, signOut } = useStore();
  const [units, setUnits] = useUnits();
  const [verifiedCerts, setVerifiedCerts] = useState<CredentialRecord[]>([]);
  useEffect(() => {
    if (!s.signedIn || s.role !== "trainer") return;
    let active = true;
    supabase.auth.getUser().then(async ({ data }) => {
      if (!data.user) return;
      const result = await supabase
        .from("certifications")
        .select("id,name,status,expires,verified_at,verified_by")
        .eq("user_id", data.user.id);
      if (active && !result.error)
        setVerifiedCerts((result.data ?? []) as CredentialRecord[]);
    });
    return () => {
      active = false;
    };
  }, [s.signedIn, s.role]);
  const [editing, setEditing] = useState(false);
  const editorName = useRef<HTMLInputElement>(null);
  const editButton = useRef<HTMLButtonElement>(null);
  useEffect(() => {
    if (editing) editorName.current?.focus();
  }, [editing]);
  const doneEditing = () => {
    setEditing(false);
    // The edit button remounts after the form closes.
    requestAnimationFrame(() => editButton.current?.focus());
  };
  const [draft, setDraft] = useState(() => ({
    name: s.name,
    profile: s.profile,
    goals: s.extra.goals,
    conditions: s.extra.conditions,
    dueDate: s.extra.dueDate ?? "",
  }));
  const [w, setW] = useState("");
  const startEdit = () => {
    setDraft({
      name: s.name,
      profile: s.profile,
      goals: s.extra.goals,
      conditions: s.extra.conditions,
      dueDate: s.extra.dueDate ?? "",
    });
    setEditing(true);
  };
  const [saving, setSaving] = useState(false);
  const save = async () => {
    if (saving) return;
    setSaving(true);
    try {
      await saveProfile((x) => ({
        ...x,
        name: draft.name.trim() || x.name,
        profile: {
          ...draft.profile,
          level: x.profile.level,
          postpartum: draft.conditions.includes("Postpartum"),
        },
        extra: {
          ...x.extra,
          goals: draft.goals,
          conditions: draft.conditions,
          pregnant: draft.conditions.includes("Pregnant"),
          dueDate: draft.dueDate,
          onboarded: true,
        },
      }));
      doneEditing();
      toast.success("Profile saved");
    } catch (error) {
      toast.error(
        error instanceof Error
          ? error.message
          : "Could not save profile. Please try again.",
      );
    } finally {
      setSaving(false);
    }
  };
  const p = editing ? draft.profile : s.profile;
  const goals = editing ? draft.goals : s.extra.goals;
  const conds = editing ? draft.conditions : s.extra.conditions;
  const updP = (k: keyof typeof p, v: string | number | boolean) =>
    setDraft((d) => ({ ...d, profile: { ...d.profile, [k]: v } }));
  const uploadPhoto = async (file: File) => {
    const { data: ud } = await supabase.auth.getUser();
    const uidNow = ud.user?.id;
    if (!uidNow || uidNow !== s.accountId) {
      toast.error("Sign in again to update your photo.");
      return;
    }
    const path = `${uidNow}/avatar`;
    const { error } = await supabase.storage
      .from("avatars")
      .upload(path, file, { upsert: true, contentType: file.type });
    if (error) {
      toast.error("Photo upload failed — try a smaller image (under 5 MB).");
      return;
    }
    set((x) => x.accountId === uidNow ? { ...x, profile: { ...x.profile, avatar: path } } : x);
    toast.success("Profile photo updated");
  };
  const bmi = p.height && p.weight ? p.weight / (p.height / 100) ** 2 : 0;

  return (
    <div className="min-w-0">
      <PageHeader
        eyebrow={s.role === "trainer" ? "Trainer account" : "Member account"}
        title={`Hi, ${s.name}`}
      >
        <div className="flex flex-wrap gap-2">
          {s.role === "member" &&
            (editing ? (
              <>
                <button
                  className="btn btn-primary"
                  disabled={saving}
                  onClick={() => void save()}
                >
                  {saving ? "Saving…" : "Save changes"}
                </button>
                <button
                  className="btn btn-ghost"
                  onClick={doneEditing}
                >
                  Cancel
                </button>
              </>
            ) : (
              <button ref={editButton} type="button" className="btn btn-primary" onClick={startEdit}>
                Edit profile
              </button>
            ))}
          <button className="btn btn-outline" onClick={signOut}>
            Sign out
          </button>
        </div>
      </PageHeader>
      <div className="mb-6">
        <WorkspaceJumpNav label="Jump to an account section" targets={[
          ["account-notifications", "Notifications"],
          ["account-settings", "Settings"],
          ...(s.role === "member" ? [
            ["fitness-goals", "Fitness goals"], ["private-progress-history", "Private progress"],
            ["fitness-calendar", "Calendar"], ["account-coaching", "Coaching"],
          ] as const : []),
          ["account-records", "Privacy and account records"], ["account-photo", "Profile photo"],
        ]} />
      </div>
      {s.signedIn && <div id="account-notifications" tabIndex={-1} className="scroll-mt-24">
        <AccountNoticeCenter trainer={s.role === "trainer"} />
      </div>}
      <details className="card mb-6 scroll-mt-24 p-5" id="account-settings" tabIndex={-1}>
        <summary className="cursor-pointer text-lg font-semibold">
          Account settings
          <span className="ml-2 text-sm font-normal text-muted-foreground">
            Notifications, workout equipment and preferences
          </span>
        </summary>
        <div className="mt-5 space-y-6 border-t border-border pt-5">
          {s.accountId && (
            <NotificationPreferences
              userId={s.accountId}
              trainer={s.role === "trainer"}
            />
          )}
          {!editing && (
            <div className="border-t border-border pt-5">
              <h3 className="mb-3 font-semibold">Workout equipment & preferences</h3>
              <GearPicker />
            </div>
          )}
        </div>
      </details>
      {s.signedIn && (
        <div className="mb-6">
          <ActiveMilestones
            days={s.activeDays}
            role={s.role === "trainer" ? "trainer" : "member"}
          />
        </div>
      )}
      {s.role === "member" && s.accountId && (
        <>
          <div id="fitness-goals" tabIndex={-1} className="scroll-mt-24">
            <MemberFitnessGoals userId={s.accountId} units={units} />
          </div>
          <MemberAccountability userId={s.accountId} />
          <MemberPlatformActivity userId={s.accountId} />
          <MemberEarnedTryumphs owner={s.accountId} />
          <MemberMatchingPreferences userId={s.accountId} />
          <div id="private-progress-history" tabIndex={-1} className="scroll-mt-24">
            <MemberProgressHistory userId={s.accountId} units={units} />
            <MemberCoreObservations userId={s.accountId} />
            <MemberProgressPhotos userId={s.accountId} />
            <MemberEducation userId={s.accountId} goals={s.extra.goals} />
          </div>
          <div id="fitness-calendar" tabIndex={-1} className="scroll-mt-24">
            <MemberFitnessCalendar userId={s.accountId} />
          </div>
          <div id="account-coaching" tabIndex={-1} className="scroll-mt-24">
            <CoachingRelationships userId={s.accountId} />
            <MembershipCoachingInbox key={s.accountId} owner={s.accountId}/>
            <CoachingFeedbackInbox userId={s.accountId} />
          </div>
          <MemberFitnessDataExport key={s.accountId} userId={s.accountId} />
        </>
      )}
      {s.role === "trainer" && s.accountId && (
        <MemberAchievementSharing key={`achievement-shares:${s.accountId}`} owner={s.accountId} achievements={[]} />
      )}
      {s.signedIn && s.accountId && <MemberEducationDesk userId={s.accountId} />}
      {s.signedIn && s.role === "member" && (
        <div className="mb-6">
          <TrainerMessages />
        </div>
      )}
      {s.signedIn && (
        <>
          <div className="card p-4">
            <ProgramLink className="text-primary underline" to="/programs">
              My workout programs · resume progress →
            </ProgramLink>
          </div>
          <MemberSessions />
        </>
      )}
      {s.role === "member" && s.accountId && (
        <><MemberAcquisitionSource owner={s.accountId}/><MemberBiographyEditor key={s.accountId} memberId={s.accountId} /><MemberTrybeVisibility key={`trybe-visibility:${s.accountId}`} owner={s.accountId}/></>
      )}
      {s.signedIn && s.accountId && (
        <div id="account-records" tabIndex={-1} className="scroll-mt-24">
          <AccountRecordsExport key={`account-records:${s.accountId}`} owner={s.accountId} member={s.role === "member"} />
          <Link className="mb-6 inline-block text-sm text-primary underline" to="/contact" search={{ purpose: "privacy" }}>
            Request other account records
          </Link>
          <AccountDeletionRequest key={s.accountId} accountId={s.accountId} />
        </div>
      )}
      <div id="account-photo" tabIndex={-1} className="card mb-6 flex flex-wrap items-center gap-4 scroll-mt-24 p-6">
        <Avatar
          size="lg"
          initials={s.name.slice(0, 2).toUpperCase()}
          src={s.profile.avatar || undefined}
        />
        <div>
          <h2 className="font-bold">Profile photo</h2>
          <p className="text-sm text-muted-foreground">
            PNG, JPG or WebP, up to 5 MB. Shown next to your name.
          </p>
          <label className="inline-block mt-2 cursor-pointer">
            <input
              type="file"
              accept="image/png,image/jpeg,image/webp"
              className="sr-only peer"
              onChange={(e) => {
                const f = e.target.files?.[0];
                if (f) void uploadPhoto(f);
                e.target.value = "";
              }}
            />
            <span className="btn btn-outline peer-focus-visible:outline-2 peer-focus-visible:outline-offset-2 peer-focus-visible:outline-primary">Upload photo</span>
          </label>
        </div>
      </div>
      {s.role === "trainer" ? (
        <div className="card space-y-3 p-6">
          <h2 className="text-xl font-bold">Coaching profile</h2>
          <p className="text-sm text-muted-foreground">
            Fitness trainer · ${s.extra.trainer.rate}/session ·{" "}
            {s.extra.trainer.specialties.join(", ") || "No specialties yet"}
          </p>
          <p
            className={
              hasVerifiedCpr(verifiedCerts)
                ? "text-success text-sm"
                : "text-warning text-sm"
            }
          >
            {hasVerifiedCpr(verifiedCerts)
              ? "Verified Pro · CPR/AED current"
              : "CPR/AED verification required for Verified Pro"}
          </p>
          <ul className="space-y-1 text-sm">
            {verifiedCerts.map((c) => (
              <li key={c.id}>
                {c.name} —{" "}
                <span
                  className={
                    credentialLabel(c) === "Verified"
                      ? "text-success"
                      : "text-warning"
                  }
                >
                  {credentialLabel(c)}
                </span>
                {c.expires ? ` · Expires ${c.expires}` : ""}
              </li>
            ))}
          </ul>
          <div className="flex flex-wrap gap-2">
            <Link to="/welcome" className="btn btn-primary">
              Edit certifications & specialties
            </Link>
            <Link to="/studio" className="btn btn-ghost">
              Open Studio
            </Link>
          </div>
        </div>
      ) : (
        <div className="grid gap-6 lg:grid-cols-2">
          <section className="card space-y-4 p-6">
            <h2 className="text-xl font-bold">Health baseline</h2>
              <Link to="/welcome" className="btn btn-outline">
                Edit workout preferences
              </Link>
            {editing ? (
              <>
                <label className="block text-sm">
                  Name
                  <input
                    ref={editorName}
                    className="field mt-1"
                    value={draft.name}
                    onChange={(e) =>
                      setDraft((d) => ({ ...d, name: e.target.value }))
                    }
                  />
                </label>
                <div className="grid grid-cols-2 gap-3">
                  <HeightInput
                    cm={p.height}
                    units={units}
                    onChange={(v) => updP("height", v)}
                  />
                  <WeightInput
                    kg={p.weight}
                    units={units}
                    onChange={(v) => updP("weight", v)}
                  />
                </div>
                <UnitToggle units={units} onChange={setUnits} />
                <label className="block text-sm">
                  Preferences
                  <input
                    className="field mt-1"
                    placeholder="e.g. low impact, quiet workouts"
                    value={p.prefs}
                    onChange={(e) => updP("prefs", e.target.value)}
                  />
                </label>
              </>
            ) : (
              <dl className="grid grid-cols-2 gap-3 text-sm">
                <div>
                  <dt className="text-muted-foreground">Height</dt>
                  <dd className="font-semibold">
                    {units === "us"
                      ? `${Math.floor(p.height / 2.54 / 12)}' ${Math.round((p.height / 2.54) % 12)}"`
                      : `${p.height} cm`}
                  </dd>
                </div>
                <div>
                  <dt className="text-muted-foreground">Weight</dt>
                  <dd className="font-semibold">
                    {fmtWeight(p.weight, units)}
                  </dd>
                </div>
                <div>
                  <dt className="text-muted-foreground">Level</dt>
                  <dd className="font-semibold">{p.level}</dd>
                </div>
                <div>
                  <dt className="text-muted-foreground">Preferences</dt>
                  <dd className="font-semibold">{p.prefs || "—"}</dd>
                </div>
              </dl>
            )}
            <div className="rounded-xl bg-secondary p-4">
              <p className="text-sm text-muted-foreground">BMI</p>
              <p className="font-display text-3xl font-bold">
                {bmi ? bmi.toFixed(1) : "—"}
              </p>
            </div>
          </section>
          <section className="space-y-6">
            <div className="card space-y-4 p-6">
              <h2 className="text-xl font-bold">Goals & needs</h2>
              {editing ? (
                <MultiDropdown
                  label="Fitness goals"
                  values={goals}
                  options={FITNESS_GOALS}
                  emptyLabel="Choose goals"
                  onChange={(values) =>
                    setDraft((d) => ({ ...d, goals: values }))
                  }
                />
              ) : (
                <p className="text-sm">{goals.join(" · ") || "No goals yet"}</p>
              )}
              <div className="flex flex-wrap gap-2">
                {editing ? NEED_OPTS.map((g) => (
                  <button
                    key={g}
                    type="button"
                    aria-pressed={conds.includes(g)}
                    className={`chip ${conds.includes(g) ? "chip-active" : ""}`}
                    onClick={() =>
                      setDraft((d) => ({
                        ...d,
                        conditions: tog(d.conditions, g),
                      }))
                    }
                  >
                    {fitnessLabel(g)}
                  </button>
                )) : conds.map((g) => <span key={g} className="chip break-words">{fitnessLabel(g)}</span>)}
              </div>
              {conds.includes("Pregnant") &&
                (editing ? (
                  <label className="block text-sm">
                    Due date (optional)
                    <input
                      type="date"
                      className="field mt-1"
                      value={draft.dueDate}
                      onChange={(e) =>
                        setDraft((d) => ({ ...d, dueDate: e.target.value }))
                      }
                    />
                  </label>
                ) : (
                  <p className="text-sm text-primary">
                    You can browse workouts trainers label for prenatal fitness.
                    These labels do not establish whether an exercise is appropriate for you.
                  </p>
                ))}
              {conds.includes("Postpartum") &&
                (editing ? (
                  <div className="grid grid-cols-2 gap-3">
                    <label className="text-sm">
                      Weeks postpartum
                      <input
                        type="number"
                        className="field mt-1"
                        value={p.weeksPostpartum}
                        onChange={(e) =>
                          updP("weeksPostpartum", e.target.value)
                        }
                      />
                    </label>
                    <label className="text-sm">
                      Ab separation (finger widths)
                      <input
                        type="number"
                        className="field mt-1"
                        value={p.drGap}
                        onChange={(e) => updP("drGap", e.target.value)}
                      />
                    </label>
                  </div>
                ) : (
                  <p className="text-sm text-primary">
                    You can browse trainer-labeled postpartum workouts and modifications.
                    For guidance based on your symptoms or recovery, ask a qualified healthcare professional.
                  </p>
                ))}
            </div>
            <div className="card space-y-3 p-6">
              <h2 className="text-xl font-bold">
                Interested in coaching on Tryumph?
              </h2>
              <p className="text-sm text-muted-foreground">
                Certified fitness trainers can apply. We review every
                application.
              </p>
              <Link
                to="/welcome"
                search={{ apply: true }}
                className="btn btn-outline"
              >
                Apply as a trainer
              </Link>
            </div>
            <div className="card space-y-3 p-6">
              <h2 className="text-xl font-bold">Weigh-ins</h2>
              <div className="flex gap-2">
                <input
                  type="number"
                  className="field"
                  aria-label={`Weight (${weightLabel(units)})`}
                  placeholder={weightLabel(units)}
                  value={w}
                  onChange={(e) => setW(e.target.value)}
                />
                <button
                  className="btn btn-primary"
                  onClick={() => {
                    if (!+w) return;
                    const kg = fromDisplayWeight(+w, units);
                    set((x) => ({
                      ...x,
                      weighIns: [
                        {
                          date: new Date().toISOString().slice(0, 10),
                          weight: kg,
                        },
                        ...x.weighIns,
                      ],
                      profile: { ...x.profile, weight: kg },
                    }));
                    setW("");
                    toast.success("Weigh-in saved");
                  }}
                >
                  Log
                </button>
              </div>
              {s.weighIns.map((x, i) => (
                <p key={i} className="flex justify-between text-sm">
                  <span className="text-muted-foreground">{x.date}</span>
                  {fmtWeight(x.weight, units)}
                </p>
              ))}
            </div>
          </section>
        </div>
      )}
    </div>
  );
}
