import { useState, type ReactNode } from "react";
import { useQuery } from "@tanstack/react-query";
import { Link } from "@tanstack/react-router";
import { MemberAccountability } from "@/components/MemberAccountability";
import { OnDemandPlayer } from "@/components/OnDemandPlayer";
import { supabase } from "@/integrations/supabase/client";
import { DISCOVERY, discoveryTags } from "@/lib/discovery";
import { trybeName } from "@/lib/data";
import {
  dashboardEncouragement,
  dashboardTimeOptions,
  rankDashboardWorkouts,
  type DashboardTime,
} from "@/lib/member-dashboard";
import { streak, type State } from "@/lib/store";
import { type WorkoutPreferences } from "@/lib/workout-preferences";

type MemberState = Pick<State, "name" | "activeDays" | "profile" | "extra">;
const DAY = 86_400_000;
const iso = (timestamp: number) => new Date(timestamp).toISOString();
const isUuid = (id: string) =>
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(id);

function dateLabel(value: string) {
  return new Date(value).toLocaleString(undefined, {
    month: "short",
    day: "numeric",
    hour: "numeric",
    minute: "2-digit",
  });
}

function RetryLoad({ label, retry }: { label: string; retry: () => void }) {
  return (
    <p role="alert" className="text-sm">
      {label}{" "}
      <button type="button" className="text-primary underline" onClick={retry}>
        Retry
      </button>
    </p>
  );
}

export function MemberDashboard({
  accountId,
  member,
}: {
  accountId: string;
  member: MemberState;
}) {
  const preferences: WorkoutPreferences = {
    goals: member.extra.goals,
    level: member.profile.level,
    styles: member.extra.styles ?? [],
    gear: member.extra.gear ?? [],
    needs: member.extra.conditions,
    quiet: member.extra.quiet ?? false,
    pregnant: member.extra.pregnant ?? false,
    postpartum: member.profile.postpartum,
  };
  const showUps = streak(member.activeDays);
  return (
    <div className="space-y-6">
      <header className="card space-y-3 p-5 sm:p-7">
        <h1 className="text-3xl font-extrabold">Welcome back, {member.name}</h1>
        <p className="text-muted-foreground">{dashboardEncouragement()}</p>
        <p className="font-semibold">
          {showUps
            ? `${showUps}-day show-up streak`
            : "Make today a show-up day"}
        </p>
        <nav
          aria-label="Member dashboard shortcuts"
          className="flex flex-wrap gap-3"
        >
          <a href="#dashboard-picks" className="btn btn-primary">
            Find a workout
          </a>
          <a href="#dashboard-progress" className="btn btn-outline">
            Log progress
          </a>
          <Link
            to="/account"
            hash="fitness-calendar"
            className="btn btn-outline"
          >
            Fitness calendar
          </Link>
          <Link
            to="/account"
            hash="private-progress-history"
            className="btn btn-outline"
          >
            Progress history
          </Link>
        </nav>
      </header>
      <DashboardWorkouts accountId={accountId} preferences={preferences} />
      <DashboardPrograms
        key={accountId}
        accountId={accountId}
        goals={preferences.goals ?? []}
      />
      <div className="grid gap-5 md:grid-cols-2">
        <DashboardGoals
          accountId={accountId}
          workoutFocus={member.extra.goals}
        />
        <div id="dashboard-progress">
          <MemberAccountability key={accountId} userId={accountId} />
        </div>
      </div>
      <DashboardCalendar accountId={accountId} />
      <DashboardTrybeUpdates accountId={accountId} />
      <DashboardFromTrainers
        accountId={accountId}
        followed={member.extra.followed ?? []}
      />
    </div>
  );
}

function DashboardGoals({
  accountId,
  workoutFocus,
}: {
  accountId: string;
  workoutFocus: string[];
}) {
  const goals = useQuery({
    queryKey: ["member-dashboard-goals", accountId],
    gcTime: 0,
    retry: false,
    queryFn: async ({ signal }) => {
      const result = await supabase
        .from("member_fitness_goals")
        .select("id,title")
        .eq("user_id", accountId)
        .eq("completed", false)
        .order("created_at", { ascending: false })
        .limit(5)
        .abortSignal(signal);
      if (result.error) throw result.error;
      return result.data;
    },
  });
  return (
    <section className="card space-y-2 p-5" aria-label="Goal reminders">
      <h2 className="text-xl font-bold">Your goals</h2>
      {goals.isPending && <p role="status">Loading your goals…</p>}
      {goals.isError && (
        <RetryLoad
          label="Your goals could not load."
          retry={() => void goals.refetch()}
        />
      )}
      {goals.isSuccess &&
        (goals.data.length ? (
          <ul className="space-y-1">
            {goals.data.map((goal) => (
              <li key={goal.id}>{goal.title}</li>
            ))}
          </ul>
        ) : (
          <p className="text-sm text-muted-foreground">
            No active goals yet. Add a goal that matters to you.
          </p>
        ))}
      {workoutFocus.length > 0 && (
        <p className="text-sm text-muted-foreground">
          Workout focus · {[...new Set(workoutFocus)].join(" · ")}
        </p>
      )}
      <Link
        to="/account"
        hash="fitness-goals"
        className="text-primary underline"
      >
        Manage goals and preferences
      </Link>
    </section>
  );
}

function DashboardPrograms({
  accountId,
  goals,
}: {
  accountId: string;
  goals: readonly string[];
}) {
  // Apply member preferences in the browser. The catalog request is identical
  // for all accounts and never carries the member's goal or health data.
  const focus = discoveryTags({ goals });
  const tags = DISCOVERY.goal
    .map(([tag]) => tag)
    .filter((tag) => focus.has(tag));
  const programs = useQuery({
    queryKey: ["member-dashboard-program-suggestions", accountId],
    enabled: tags.length > 0,
    retry: false,
    queryFn: async ({ signal }) => {
      const result = await supabase
        .from("discoverable_programs")
        .select("id,title,discovery_focus_tags")
        .eq("builder_version", 2)
        .eq("published", true)
        .eq("summary->>mode", "free")
        .order("created_at", { ascending: false })
        .order("id", { ascending: false })
        .limit(100)
        .abortSignal(signal);
      if (result.error) throw result.error;
      return result.data;
    },
  });
  const picks = (programs.isSuccess ? programs.data : [])
    .flatMap((program) => {
      const score = tags.filter((tag) =>
        program.discovery_focus_tags?.includes(tag),
      ).length;
      return program.id && program.title && score
        ? [{ id: program.id, title: program.title, score }]
        : [];
    })
    .sort((a, b) => b.score - a.score)
    .slice(0, 3);

  return (
    <section className="card space-y-3 p-5" aria-label="Program suggestions">
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <h2 className="text-xl font-bold">Programs for your goals</h2>
        <Link to="/programs" className="text-primary underline">
          Browse programs
        </Link>
      </div>
      {!tags.length && (
        <p>
          Choose a workout focus in your preferences to see program suggestions.
        </p>
      )}
      {tags.length > 0 && programs.isPending && (
        <p role="status">Finding programs…</p>
      )}
      {tags.length > 0 && programs.isError && (
        <RetryLoad
          label="Program suggestions are unavailable."
          retry={() => void programs.refetch()}
        />
      )}
      {tags.length > 0 &&
        programs.isSuccess &&
        (picks.length ? (
          <ul className="grid gap-2 sm:grid-cols-3">
            {picks.map((program) => (
              <li key={program.id}>
                <Link
                  to="/programs/$id"
                  params={{ id: program.id }}
                  className="block rounded-lg bg-secondary p-3 underline"
                >
                  {program.title}
                </Link>
              </li>
            ))}
          </ul>
        ) : (
          <p>No recent free programs match your workout focus.</p>
        ))}
    </section>
  );
}

function DashboardWorkouts({
  accountId,
  preferences,
}: {
  accountId: string;
  preferences: WorkoutPreferences;
}) {
  const [time, setTime] = useState<DashboardTime>(20);
  const [activeSuggestion, setActiveSuggestion] = useState(0);
  const [playing, setPlaying] = useState(false);
  const workouts = useQuery({
    queryKey: ["member-dashboard-workouts", accountId, time],
    retry: false,
    queryFn: async ({ signal }) => {
      let request = supabase
        .from("public_workout_catalog")
        .select(
          "id,title,category,level,minutes,equipment,required_equipment,pregnancy_safe,discovery_tags,breaks,break_seconds,modification_notes",
        )
        .eq("review_status", "approved")
        .order("created_at", { ascending: false })
        .limit(100);
      request =
        time === 30 ? request.gte("minutes", 30) : request.lte("minutes", time);
      const result = await request.abortSignal(signal);
      if (result.error) throw result.error;
      return result.data;
    },
  });
  const picks = workouts.isError
    ? []
    : rankDashboardWorkouts(workouts.data ?? [], preferences, time);
  const picked = picks[activeSuggestion % Math.max(1, picks.length)];
  return (
    <section
      id="dashboard-picks"
      className="card space-y-4 p-5"
      aria-label="Workout suggestions"
    >
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <h2 className="text-xl font-bold">Pick For Me</h2>
        <Link className="text-primary underline" to="/on-demand">
          Explore all workouts
        </Link>
      </div>
      <fieldset className="flex flex-wrap gap-2">
        <legend className="mb-2 font-semibold">
          How much time do you have?
        </legend>
        {dashboardTimeOptions.map((option) => (
          <button
            type="button"
            className={`chip ${option === time ? "chip-active" : ""}`}
            aria-pressed={option === time}
            key={option}
            onClick={() => {
              setTime(option);
              setActiveSuggestion(0);
              setPlaying(false);
            }}
          >
            {option === 30 ? "30+ min" : `${option} min`}
          </button>
        ))}
      </fieldset>
      {workouts.isPending && <p role="status">Finding workout suggestions…</p>}
      {workouts.isError && (
        <RetryLoad
          label="Workout suggestions are unavailable."
          retry={() => void workouts.refetch()}
        />
      )}
      {workouts.isSuccess && !picked && (
        <p>
          No approved workouts match your time and current needs. Try a
          different amount of time or browse the catalog.
        </p>
      )}
      {picked && (
        <div className="rounded-lg bg-secondary p-4">
          <div aria-live="polite">
            <h3 className="font-bold">{picked.title}</h3>
            <p className="text-sm text-muted-foreground">
              {picked.category} · {picked.minutes} min
            </p>
          </div>
          <div className="mt-3 flex flex-wrap gap-2">
            <button
              type="button"
              className="btn btn-primary"
              onClick={() => setPlaying(true)}
            >
              Start workout
            </button>
            {picks.length > 1 && (
              <button
                type="button"
                className="btn btn-outline"
                onClick={() => {
                  setPlaying(false);
                  setActiveSuggestion((n) => n + 1);
                }}
              >
                Pick again
              </button>
            )}
          </div>
        </div>
      )}
      {picked && playing && (
        <OnDemandPlayer
          key={picked.id}
          video={picked}
          onClose={() => setPlaying(false)}
        />
      )}
    </section>
  );
}

function DashboardCalendar({ accountId }: { accountId: string }) {
  const calendar = useQuery({
    queryKey: ["member-dashboard-calendar", accountId],
    gcTime: 0,
    retry: false,
    queryFn: async ({ signal }) => {
      const now = Date.now();
      const result = await supabase
        .rpc("list_member_calendar", {
          p_from: iso(now),
          p_until: iso(now + 30 * DAY),
        })
        .abortSignal(signal);
      if (result.error) throw result.error;
      return result.data;
    },
  });
  const active = calendar.isSuccess
    ? calendar.data.filter(
        (entry) => entry.status === "scheduled" || entry.status === "live",
      )
    : [];
  const live = active.filter((entry) => entry.kind === "live").slice(0, 3);
  const plans = active.filter((entry) => entry.kind === "plan").slice(0, 3);
  const shared = active
    .filter(
      (entry) => entry.kind === "partner_plan" || entry.kind === "partner_live",
    )
    .slice(0, 3);
  return (
    <section
      className="card space-y-3 p-5"
      aria-label="Upcoming fitness activities"
    >
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <h2 className="text-xl font-bold">Coming up</h2>
        <Link
          to="/account"
          hash="fitness-calendar"
          className="text-primary underline"
        >
          Open your fitness calendar
        </Link>
      </div>
      {calendar.isPending && (
        <p role="status">Loading your fitness activities…</p>
      )}
      {calendar.isError && (
        <RetryLoad
          label="Your fitness activities could not load."
          retry={() => void calendar.refetch()}
        />
      )}
      {calendar.isSuccess && (
        <div className="grid gap-3 md:grid-cols-3">
          <DashboardList
            title="Live reservations"
            empty="No upcoming reservations."
            entries={live.map((entry) => ({
              key: entry.id,
              label: (
                <Link to="/live" className="underline">
                  {entry.title}
                </Link>
              ),
              detail: dateLabel(entry.starts_at),
            }))}
          />
          <DashboardList
            title="Planned workouts"
            empty="Add a plan to your fitness calendar."
            entries={plans.map((entry) => ({
              key: entry.id,
              label: entry.workout_id ? (
                <Link
                  to="/on-demand"
                  search={{ v: entry.workout_id }}
                  className="underline"
                >
                  {entry.title}
                </Link>
              ) : (
                entry.title
              ),
              detail: dateLabel(entry.starts_at),
            }))}
          />
          <DashboardList
            title="Shared accountability"
            empty="Activities your partners choose to share will appear here."
            entries={shared.map((entry) => ({
              key: entry.id,
              label: entry.title,
              detail: `${dateLabel(entry.starts_at)}${entry.owner_name ? ` · ${entry.owner_name}` : ""}`,
            }))}
          />
        </div>
      )}
    </section>
  );
}

function DashboardTrybeUpdates({ accountId }: { accountId: string }) {
  const updates = useQuery({
    queryKey: ["member-dashboard-trybes", accountId],
    gcTime: 0,
    retry: false,
    queryFn: async ({ signal }) => {
      const membership = await supabase
        .from("trybe_memberships")
        .select("trybe_id")
        .eq("user_id", accountId)
        .order("joined_at", { ascending: false })
        .limit(80)
        .abortSignal(signal);
      if (membership.error) throw membership.error;
      const ids = membership.data.map((row) => row.trybe_id);
      if (!ids.length) return [];
      const [posts, groups] = await Promise.all([
        supabase
          .from("posts")
          .select("id,trybe,kind,text")
          .in("trybe", ids)
          .eq("is_hidden", false)
          .order("created_at", { ascending: false })
          .limit(4)
          .abortSignal(signal),
        supabase.rpc("my_trybe_groups").abortSignal(signal),
      ]);
      if (posts.error) throw posts.error;
      const names = new Map(
        (groups.data ?? []).map((group) => [group.id, group.name]),
      );
      return posts.data.map((post) => ({
        ...post,
        groupName: names.get(post.trybe) ?? trybeName(post.trybe),
      }));
    },
  });
  return (
    <section className="card space-y-3 p-5" aria-label="Trybe updates">
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <h2 className="text-xl font-bold">Trybe updates</h2>
        <Link to="/trybes" className="text-primary underline">
          Open Trybes
        </Link>
      </div>
      {updates.isPending && <p role="status">Loading joined Trybe updates…</p>}
      {updates.isError && (
        <RetryLoad
          label="Trybe updates could not load."
          retry={() => void updates.refetch()}
        />
      )}
      {updates.isSuccess && !updates.data.length && (
        <p className="text-sm text-muted-foreground">
          Recent posts from Trybes you join will appear here.
        </p>
      )}
      {updates.isSuccess && (
        <ul className="space-y-2">
          {updates.data.map((post) => (
            <li key={post.id}>
              <Link
                to="/trybes"
                search={{
                  t: post.trybe,
                  ...(post.kind === "Poll" ? { poll: post.id } : {}),
                }}
                className="font-semibold underline"
              >
                {post.groupName}
              </Link>
              <p className="line-clamp-2 text-sm text-muted-foreground">
                {post.text}
              </p>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}

function DashboardFromTrainers({
  accountId,
  followed,
}: {
  accountId: string;
  followed: string[];
}) {
  const ids = [...new Set(followed.filter(isUuid))].slice(-50);
  const trainerUpdates = useQuery({
    queryKey: ["member-dashboard-followed", accountId, ids],
    enabled: ids.length > 0,
    gcTime: 0,
    retry: false,
    queryFn: async ({ signal }) => {
      const now = Date.now();
      const recent = iso(now - 30 * DAY);
      const [workouts, programs, lives] = await Promise.all([
        supabase
          .from("public_workout_catalog")
          .select("id,title")
          .eq("review_status", "approved")
          .in("user_id", ids)
          .gte("created_at", recent)
          .order("created_at", { ascending: false })
          .limit(3)
          .abortSignal(signal),
        supabase
          .from("discoverable_programs")
          .select("id,title")
          .eq("builder_version", 2)
          .eq("published", true)
          .in("trainer_id", ids)
          .gte("created_at", recent)
          .order("created_at", { ascending: false })
          .limit(3)
          .abortSignal(signal),
        supabase
          .from("discoverable_lives")
          .select("id,title,starts_at")
          .in("trainer_id", ids)
          .eq("status", "scheduled")
          .gte("starts_at", iso(now))
          .order("starts_at")
          .limit(3)
          .abortSignal(signal),
      ]);
      if (workouts.error || programs.error || lives.error)
        throw workouts.error ?? programs.error ?? lives.error;
      return {
        workouts: workouts.data ?? [],
        programs: programs.data ?? [],
        lives: lives.data ?? [],
      };
    },
  });
  return (
    <section
      className="card space-y-3 p-5"
      aria-label="From trainers you follow"
    >
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <h2 className="text-xl font-bold">From trainers you follow</h2>
        <Link to="/trainers" className="text-primary underline">
          Find trainers
        </Link>
      </div>
      {!ids.length && (
        <p className="text-sm text-muted-foreground">
          Follow trainers to see recent workouts and programs and upcoming
          classes here.
        </p>
      )}
      {ids.length > 0 && trainerUpdates.isPending && (
        <p role="status">Loading trainer updates…</p>
      )}
      {trainerUpdates.isError && (
        <RetryLoad
          label="Trainer updates could not load."
          retry={() => void trainerUpdates.refetch()}
        />
      )}
      {trainerUpdates.isSuccess && (
        <div className="grid gap-3 md:grid-cols-3">
          <DashboardList
            title="New workouts"
            empty="No recent workouts."
            entries={trainerUpdates.data.workouts.flatMap((item) =>
              item.id && item.title
                ? [
                    {
                      key: item.id,
                      label: (
                        <Link
                          to="/on-demand"
                          search={{ v: item.id }}
                          className="underline"
                        >
                          {item.title}
                        </Link>
                      ),
                    },
                  ]
                : [],
            )}
          />
          <DashboardList
            title="New programs"
            empty="No recent programs."
            entries={trainerUpdates.data.programs.flatMap((item) =>
              item.id && item.title
                ? [
                    {
                      key: item.id,
                      label: (
                        <Link
                          to="/programs/$id"
                          params={{ id: item.id }}
                          className="underline"
                        >
                          {item.title}
                        </Link>
                      ),
                    },
                  ]
                : [],
            )}
          />
          <DashboardList
            title="Upcoming live classes"
            empty="No upcoming classes."
            entries={trainerUpdates.data.lives.flatMap((item) =>
              item.id && item.title && item.starts_at
                ? [
                    {
                      key: item.id,
                      label: (
                        <Link to="/live" className="underline">
                          {item.title}
                        </Link>
                      ),
                      detail: dateLabel(item.starts_at),
                    },
                  ]
                : [],
            )}
          />
        </div>
      )}
    </section>
  );
}

function DashboardList({
  title,
  empty,
  entries,
}: {
  title: string;
  empty: string;
  entries: { key: string; label: ReactNode; detail?: string }[];
}) {
  return (
    <div className="rounded-lg bg-secondary p-4">
      <h3 className="font-semibold">{title}</h3>
      {entries.length ? (
        <ul className="mt-2 space-y-3 text-sm">
          {entries.map((entry) => (
            <li key={entry.key}>
              {entry.label}
              {entry.detail && (
                <p className="text-muted-foreground">{entry.detail}</p>
              )}
            </li>
          ))}
        </ul>
      ) : (
        <p className="mt-2 text-sm text-muted-foreground">{empty}</p>
      )}
    </div>
  );
}
