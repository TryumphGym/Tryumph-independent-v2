import { trackDiscoveryDemand } from "@/lib/demand";
import { DiscoveryFilters } from "./DiscoveryFilters";
import { useEffect, useState } from "react";
import { Link } from "@tanstack/react-router";
import { supabase } from "@/integrations/supabase/client";
import { useUserId } from "@/lib/community";
import type { ProgramSummary } from "@/lib/programs";
import type { Tables } from "@/integrations/supabase/types";
export function ProgramCatalog({ trainerId }: { trainerId?: string }) {
  const me = useUserId();
  const [focus, setFocus] = useState<string[]>([]);
  const [items, setItems] = useState<Tables<"trainer_programs">[]>([]),
    [loading, setLoading] = useState(true),
    [error, setError] = useState(false),
    [attempt, setAttempt] = useState(0),
    [search, setSearch] = useState(""),
    [mode, setMode] = useState("all"),
    [category, setCategory] = useState("all"),
    [page, setPage] = useState(0),
    [hasNext, setHasNext] = useState(false),
    [queryText, setQueryText] = useState("");
  useEffect(() => {
    const timer = window.setTimeout(() => {
      setQueryText(search.replace(/[%_]/g, "").trim());
      setPage(0);
    }, 300);
    return () => window.clearTimeout(timer);
  }, [search]);
  useEffect(() => {
    let active = true;
    setLoading(true);
    setError(false);
    void (async () => {
      let query = supabase
        .from("discoverable_programs")
        .select("*")
        .eq("builder_version", 2)
        .eq("published", true)
        .order("created_at", { ascending: false })
        .order("id", { ascending: false })
        .range(page * 12, page * 12 + 12);
      if (focus.length) query = query.contains("discovery_focus_tags", focus);
      if (queryText) query = query.ilike("title", `%${queryText}%`);
      if (mode !== "all") query = query.eq("summary->>mode", mode);
      if (category !== "all") query = query.eq("summary->>category", category);
      if (trainerId) query = query.eq("trainer_id", trainerId);
      const result = await query;
      if (!active) return;
      if (result.error) {
        setError(true);
        setItems([]);
      } else {
        if (me && !trainerId)
          trackDiscoveryDemand({
            source: "programs",
            query: queryText,
            tags: focus,
            category: category === "all" ? "" : category,
          });
        setItems(result.data.slice(0, 12) as Tables<"trainer_programs">[]);
        setHasNext(result.data.length > 12);
      }
      setLoading(false);
    })().catch(() => {
      if (!active) return;
      setError(true);
      setItems([]);
      setLoading(false);
    });
    return () => {
      active = false;
    };
  }, [trainerId, me, page, mode, category, queryText, focus, attempt]);

  function clearFilters() {
    setSearch("");
    setQueryText("");
    setMode("all");
    setCategory("all");
    setFocus([]);
    setPage(0);
  }
  return (
    <section className="space-y-4" aria-label="Workout programs">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 className="text-2xl font-bold">Structured workout programs</h2>
        <Link to="/studio" className="text-primary underline">
          Trainer program studio
        </Link>
      </div>
      <p className="text-sm text-muted-foreground">
        Build a routine over several weeks. Free on-demand workouts remain
        available without a recurring membership.
      </p>
      {me && !trainerId && <ProgramLibrary key={me} userId={me} />}
      <DiscoveryFilters
        value={focus}
        onChange={(v) => {
          setFocus(v);
          setPage(0);
        }}
      />
      <div className="grid gap-3 sm:grid-cols-3">
        <label>
          Search programs
          <input
            className="field"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Program title"
          />
        </label>
        <label>
          Access
          <select
            className="field"
            value={mode}
            onChange={(e) => {
              setMode(e.target.value);
              setPage(0);
            }}
          >
            <option value="all">All programs</option>
            <option value="free">Free</option>
            <option value="members">Members Only</option>
            <option value="native">Native purchase</option>
            <option value="external">External seller</option>
          </select>
        </label>
        <label>
          Category
          <select
            className="field"
            value={category}
            onChange={(e) => {
              setCategory(e.target.value);
              setPage(0);
            }}
          >
            <option value="all">All categories</option>
            {[
              "Strength",
              "Cardio",
              "Mobility",
              "Yoga",
              "Pilates",
              "Recovery",
              "General Fitness",
            ].map((c) => (
              <option key={c}>{c}</option>
            ))}
          </select>
        </label>
      </div>
      {(search || mode !== "all" || category !== "all" || focus.length > 0) && (
        <button
          type="button"
          className="btn btn-outline"
          onClick={clearFilters}
        >
          Clear program filters
        </button>
      )}
      {loading ? (
        <p role="status">Loading programs…</p>
      ) : error ? (
        <p role="alert">
          Programs are unavailable right now.{" "}
          <button
            type="button"
            className="underline"
            onClick={() => setAttempt((value) => value + 1)}
          >
            Retry programs
          </button>
        </p>
      ) : items.length ? (
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {items.map(programCard)}
        </div>
      ) : (
        <p className="card p-6">
          No published programs match these filters yet.
        </p>
      )}
      <nav
        aria-label="Program catalog pages"
        className="flex items-center gap-3"
      >
        <button
          className="btn btn-outline"
          disabled={page === 0 || loading}
          onClick={() => setPage((n) => n - 1)}
        >
          Previous page
        </button>
        <span>Page {page + 1}</span>
        <button
          className="btn btn-outline"
          disabled={!hasNext || loading || error}
          onClick={() => setPage((n) => n + 1)}
        >
          Next page
        </button>
      </nav>
    </section>
  );
}

function programCard(p: Tables<"trainer_programs">) {
  const s = p.summary as unknown as ProgramSummary;
  return (
    <article key={p.id} className="card overflow-hidden">
      <Link to="/programs/$id" params={{ id: p.id }} className="block p-5">
        {s.cover_url && (
          <img
            src={s.cover_url}
            alt=""
            referrerPolicy="no-referrer"
            className="mb-3 aspect-video w-full rounded object-cover"
            loading="lazy"
          />
        )}
        <h3 className="text-lg font-bold">{p.title}</h3>
        <p className="mt-2 line-clamp-3 text-sm text-muted-foreground">
          {p.description}
        </p>
        <p className="mt-3 text-sm">
          {s.duration_weeks} weeks · {s.difficulty} ·{" "}
          {s.mode === "free"
            ? "Free enrollment"
            : s.mode === "members"
              ? "Members Only"
              : s.mode === "external"
                ? "External seller"
                : `$${(s.price_cents / 100).toFixed(2)}`}
        </p>
        <p className="text-xs">
          {s.access_period === "lifetime"
            ? "Lifetime access"
            : `${s.access_period} days from confirmation`}
        </p>
        <p className="mt-2 text-primary">View program →</p>
      </Link>
    </article>
  );
}

function ProgramLibrary({ userId }: { userId: string }) {
  const [page, setPage] = useState(0);
  const [result, setResult] = useState<{
    page: number;
    rows: Tables<"trainer_programs">[];
    hasNext: boolean;
  } | null>(null);
  const [errorPage, setErrorPage] = useState<number | null>(null);
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    let active = true;
    const load = async () => {
      const enrollments = await supabase
        .from("program_member_enrollments")
        .select("program_id")
        .eq("user_id", userId)
        .order("created_at", { ascending: false })
        .order("program_id", { ascending: false })
        .range(page * 20, page * 20 + 20);
      if (!active) return;
      if (enrollments.error) throw enrollments.error;
      const ids = [
        ...new Set(
          enrollments.data
            .slice(0, 20)
            .flatMap((row) => (row.program_id ? [row.program_id] : [])),
        ),
      ];
      if (!ids.length) {
        setResult({ page, rows: [], hasNext: false });
        return;
      }
      const programs = await supabase
        .from("trainer_programs")
        .select("*")
        .in("id", ids);
      if (!active) return;
      if (programs.error) throw programs.error;
      const byId = new Map(
        programs.data.map((program) => [program.id, program]),
      );
      setResult({
        page,
        rows: ids.flatMap((id) => byId.get(id) ?? []),
        hasNext: enrollments.data.length > 20,
      });
    };
    void load().catch(() => {
      if (active) setErrorPage(page);
    });
    return () => {
      active = false;
    };
  }, [userId, page, attempt]);

  const current = result?.page === page ? result : null;
  if (current && !current.rows.length && page === 0 && !current.hasNext)
    return null;

  return (
    <section aria-label="My programs">
      <h3 className="mb-3 text-lg font-bold">My programs · resume</h3>
      {errorPage === page ? (
        <p role="alert">
          Your program library could not load.{" "}
          <button
            type="button"
            className="underline"
            onClick={() => {
              setErrorPage(null);
              setAttempt((value) => value + 1);
            }}
          >
            Retry
          </button>
        </p>
      ) : !current ? (
        <p role="status">Loading your programs…</p>
      ) : current.rows.length ? (
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {current.rows.map(programCard)}
        </div>
      ) : (
        <p>No programs are available on this page.</p>
      )}
      {(page > 0 || current?.hasNext) && (
        <nav
          aria-label="My program library pages"
          className="mt-3 flex flex-wrap gap-3"
        >
          <button
            type="button"
            className="btn btn-outline"
            disabled={page === 0}
            onClick={() => setPage((value) => value - 1)}
          >
            Previous in library
          </button>
          <span>Library page {page + 1}</span>
          <button
            type="button"
            className="btn btn-outline"
            disabled={!current?.hasNext}
            onClick={() => setPage((value) => value + 1)}
          >
            More in library
          </button>
        </nav>
      )}
    </section>
  );
}
