import { WorkWithMe, TrainerUpcomingLives } from "@/components/CreatorBusiness";
import { discoveryLabels } from "@/lib/discovery";
import {
  CreatorMembership,
  CreatorVideos,
} from "@/components/CreatorMembership";
import { ProgramCatalog } from "@/components/ProgramCatalog";
import { createFileRoute, Link } from "@tanstack/react-router";
import { useEffect, useState } from "react";
import { Avatar } from "@/components/Avatar";
import { isPublicTrainerDirectory, trainerExperienceLabel, type PublicTrainer } from "@/lib/public-trainers";
import { PrivateBookingForm } from "@/components/PrivateBookingForm";
import { TrainerStorefront } from "@/components/TrainerStorefront";
import { CoachingRequest } from "@/components/CoachingRelationships";
import { useStore } from "@/lib/store";
import { TrainerMessages } from "@/components/TrainerMessages";
import { TrainerReviews } from "@/components/TrainerReviews";
import { TrainerAchievementBadges } from "@/components/TrainerAchievementBadges";
import { TrainerPublicWorkouts } from "@/components/TrainerPublicWorkouts";
import { TrainerProfileVisit } from "@/components/TrainerProfileVisit";
import { useUserId } from "@/lib/community";

export const Route = createFileRoute("/trainers/$id")({
  head: () => ({ meta: [{ title: "Trainer Profile — Tryumph Gym" }] }),
  component: TrainerProfile,
});
function TrainerProfile() {
  const { id } = Route.useParams();
  const viewer = useUserId();
  return <TrainerProfileContent key={`${id}:${viewer ?? "public"}`} id={id} viewer={viewer} />;
}
function TrainerProfileContent({ id, viewer }: { id: string; viewer: string | null }) {
  const { s } = useStore();
  const accountReady = viewer !== null && s.signedIn && s.accountId === viewer;
  const [attempt, setAttempt] = useState(0);
  const [trainer, setTrainer] = useState<PublicTrainer | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(false);
  const [showMessages, setShowMessages] = useState(false);
  useEffect(() => {
    const controller = new AbortController();
    setLoading(true);
    setError(false);
    setTrainer(null);
    setShowMessages(false);
    fetch("/api/public/trainers", { signal: controller.signal })
      .then(async (r) => {
        if (!r.ok) throw new Error("Directory unavailable");
        return r.json() as Promise<{ trainers: PublicTrainer[] }>;
      })
      .then((r) => {
        if (controller.signal.aborted) return;
        if (!isPublicTrainerDirectory(r)) throw new Error("Invalid trainer directory");
        setTrainer(r.trainers.find((t) => t.id === id) ?? null);
        setError(false);
      })
      .catch(() => {
        if (!controller.signal.aborted) setError(true);
      })
      .finally(() => {
        if (!controller.signal.aborted) setLoading(false);
      });
    return () => controller.abort();
  }, [id, attempt]);
  const offersCoaching = !!trainer && trainer.rate > 0 && (!trainer.services || trainer.services.includes("coaching"));
  return (
    <div className="space-y-6">
      <Link to="/trainers" className="text-sm text-muted-foreground">
        ← All trainers
      </Link>
      {loading && <p role="status" className="card p-8">Loading trainer…</p>}
      {error && (
        <section className="card space-y-3 p-6">
          <h1 className="text-2xl font-bold">Trainer profile unavailable</h1>
          <p role="alert">Unable to load this profile right now.</p>
          <button type="button" className="btn btn-outline" onClick={() => setAttempt(n => n + 1)}>Retry profile</button>
        </section>
      )}
      {!loading && !error && !trainer && (
        <section className="card space-y-3 p-6">
          <h1 className="text-2xl font-bold">Trainer profile unavailable</h1>
          <p>Trainer not found or not currently verified.</p>
        </section>
      )}
      {!loading && !error && trainer?.id === id && accountReady && viewer !== trainer.id && (
          <TrainerProfileVisit key={trainer.id} trainerId={trainer.id} />
        )}
      {!loading && !error && trainer && (
        <section className="card flex flex-wrap items-center gap-6 p-6">
          {trainer.avatarUrl ? (
            <img
              src={trainer.avatarUrl}
              alt={`${trainer.name} profile`}
              className="h-20 w-20 rounded-full object-cover"
              referrerPolicy="no-referrer"
            />
          ) : (
            <Avatar
              initials={trainer.name
                .split(/\s+/)
                .map((x) => x[0] ?? "")
                .join("")
                .slice(0, 2)
                .toUpperCase()}
              size="lg"
            />
          )}
          <div className="min-w-0 flex-1 break-words">
            <p className="eyebrow">Verified trainer</p>
            <h1 className="mt-1 text-3xl font-bold">{trainer.name}</h1>
            <p className="mt-2 text-muted-foreground">
              {trainer.bio || "This trainer has not added a bio yet."}
            </p>
            <p className="mt-2 text-sm">Coaching experience (self-reported): {trainerExperienceLabel(trainer.experienceYears)}</p>
            {!!trainer.achievements?.length && (
              <div className="mt-3 space-y-1.5">
                <p className="text-sm font-semibold">Tryumph achievements</p>
                <TrainerAchievementBadges ids={trainer.achievements} />
                <p className="text-xs text-muted-foreground">
                  Activity milestones, separate from verified qualifications.
                </p>
              </div>
            )}
            <div className="mt-3 flex flex-wrap gap-2">
              <div>
                <p className="text-sm font-semibold">
                  Independently verified current qualifications
                </p>
                <div className="mt-2 flex flex-wrap gap-2">
                  {trainer.qualifications.map((q) => (
                    <span key={q} className="chip">
                      {q}
                    </span>
                  ))}
                </div>
              </div>
            </div>
            <div className="mt-3">
              <p className="text-sm font-semibold">
                Self-described areas of focus
              </p>
              <p className="mt-1 text-sm">
                {[
                  ...new Set([
                    ...trainer.specialties,
                    ...discoveryLabels(trainer.focus_tags ?? []),
                  ]),
                ].join(" · ") || "See trainer introduction"}
              </p>
              <p className="text-xs text-muted-foreground">
                Focus labels are not medical qualifications or individual
                medical clearance.
              </p>
            </div>
            <div className="mt-3 flex flex-wrap gap-3">
              {trainer.website && (
                <a
                  className="text-primary underline"
                  href={trainer.website}
                  target="_blank"
                  rel="noopener noreferrer"
                >
                  Website
                </a>
              )}
              {trainer.instagram && (
                <a
                  className="text-primary underline"
                  href={trainer.instagram}
                  target="_blank"
                  rel="noopener noreferrer"
                >
                  Instagram
                </a>
              )}
              <Link
                className="text-primary underline"
                to="/trybes"
                search={{ t: `coach-${trainer.id}` }}
              >
                Join free Trybe
              </Link>
            </div>
          </div>
          {offersCoaching && <div className="text-right">
            <p className="font-display text-2xl font-bold">${trainer.rate}</p>
            <p className="text-sm text-muted-foreground">per coaching session</p>
          </div>}
        </section>
      )}
      {trainer && (
        <section className="space-y-3">
          {accountReady && viewer !== trainer.id ? <button
            type="button"
            className="btn btn-outline"
            aria-expanded={showMessages}
            onClick={() => setShowMessages((x) => !x)}
          >
            {showMessages ? "Close messages" : "Message Trainer"}
          </button> : !viewer ? <Link to="/account" className="btn btn-outline">Sign in to message this trainer</Link> : null}
          {accountReady && viewer !== trainer.id && showMessages && <TrainerMessages selectedTrainerId={trainer.id} />}
          {accountReady &&
            s.role === "member" &&
            (!trainer.services || trainer.services.includes("coaching")) && (
              <CoachingRequest
                key={`${viewer}:${trainer.id}`}
                userId={viewer}
                trainerId={trainer.id}
              />
            )}
        </section>
      )}
      {trainer && offersCoaching && (
          <PrivateBookingForm trainerId={trainer.id} rate={trainer.rate} />
        )}
      {trainer && <section aria-label="Trainer live availability"><TrainerUpcomingLives trainerId={trainer.id} /><Link className="btn btn-outline mt-2" to="/live" search={{trainer:trainer.id}}>Browse this trainer’s live schedule</Link></section>}
      {trainer && <WorkWithMe trainerId={trainer.id} />}
      {trainer && <TrainerStorefront trainerId={trainer.id} />}
      {trainer && (
        <>
          <CreatorMembership trainerId={trainer.id} />
          <CreatorVideos trainerId={trainer.id} />
        </>
      )}
      {trainer && <section aria-label="Trainer workout directory"><TrainerPublicWorkouts trainerId={trainer.id}/><Link className="btn btn-outline mt-2" to="/on-demand" search={{trainer:trainer.id}}>Browse this trainer’s workouts</Link></section>}
      {trainer && <section aria-label="Trainer program directory"><ProgramCatalog trainerId={trainer.id} /><Link to="/programs" search={{trainer:trainer.id}} className="btn btn-outline mt-2">Browse this trainer’s programs</Link></section>}
      {trainer && (
        <TrainerReviews
          key={`${trainer.id}:${accountReady ? viewer : "public"}`}
          trainerId={trainer.id}
          viewerId={accountReady ? viewer : null}
        />
      )}
    </div>
  );
}
