import { renderHook, waitFor } from "@testing-library/react";
import { beforeEach, expect, it, vi } from "vitest";
import { usePosts } from "./community";
import { followedTrainerIds, isFromFollowedTrainer } from "./trybe-feed";

const trainer = "11111111-1111-4111-8111-111111111111";
const other = "22222222-2222-4222-8222-222222222222";
const viewer = "33333333-3333-4333-8333-333333333333";
const { from, queries } = vi.hoisted(() => ({
  from: vi.fn(),
  queries: [] as { table: string; filters: unknown[][] }[],
}));

vi.mock("@/integrations/supabase/client", () => ({ supabase: { from } }));

beforeEach(() => {
  queries.length = 0;
  from.mockImplementation((table: string) => {
    const filters: unknown[][] = [];
    queries.push({ table, filters });
    const query = {
      select: () => query,
      order: () => query,
      range: () => query,
      in: (...args: unknown[]) => { filters.push(["in", ...args]); return query; },
      or: (...args: unknown[]) => { filters.push(["or", ...args]); return query; },
      eq: (...args: unknown[]) => { filters.push(["eq", ...args]); return query; },
      then: (done: (value: { data: unknown[]; error: null }) => unknown) => done({
        data: table === "posts" ? [
          { id: "authorized", author_id: trainer, official: false, text: "A readable announcement" },
        ] : [],
        error: null,
      }),
    };
    return query;
  });
});

it("normalizes saved trainer IDs and rejects unrelated and official posts", () => {
  expect(followedTrainerIds([trainer, other, trainer, "invalid", null, {}])).toEqual([trainer, other]);
  expect(isFromFollowedTrainer({ author_id: other }, [trainer])).toBe(false);
  expect(isFromFollowedTrainer({ author_id: null }, [trainer])).toBe(false);
  expect(isFromFollowedTrainer({ author_id: trainer, official: true }, [trainer])).toBe(false);
  expect(isFromFollowedTrainer({ author_id: trainer }, [trainer])).toBe(true);
});

it("queries only followed authors using the same authorized posts path and clears stale results", async () => {
  const { result, rerender } = renderHook(
    ({ ids }: { ids: string[] }) => usePosts(viewer, "following", [], undefined, undefined, ids),
    { initialProps: { ids: [trainer] } },
  );
  await waitFor(() => expect(result.current.posts.map((post) => post.id)).toEqual(["authorized"]));
  expect(queries.find((query) => query.table === "posts")?.filters).toEqual([
    ["in", "author_id", [trainer]], ["eq", "official", false],
  ]);
  expect(queries.some((query) => query.table === "profiles")).toBe(false);
  from.mockClear();
  rerender({ ids: [] });
  await waitFor(() => expect(result.current.posts).toEqual([]));
  expect(from).not.toHaveBeenCalled();
});

it("combines joined groups and followed authors in one paginated RLS query", async () => {
  const { result } = renderHook(() =>
    usePosts(viewer, "all", ["group-members"], undefined, undefined, [trainer, "invalid"]),
  );
  await waitFor(() => expect(result.current.posts).toHaveLength(1));
  expect(queries.find((query) => query.table === "posts")?.filters).toEqual([
    ["or", `trybe.in.("group-members","official"),and(author_id.in.(${trainer}),official.eq.false),audience.eq.subscribers`],
  ]);
});

it("includes subscriber posts through the same RLS query even without a follow or joined group",async()=>{
 const {result}=renderHook(()=>usePosts(viewer,"all",[]));
 await waitFor(()=>expect(result.current.posts).toHaveLength(1));
 expect(queries.find(q=>q.table==="posts")?.filters).toEqual([["or",'trybe.in.("official"),audience.eq.subscribers']]);
});
