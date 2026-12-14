import { renderHook, waitFor } from "@testing-library/react";
import { beforeEach, expect, it, vi } from "vitest";
import { usePosts } from "./community";
import { followedTrainerIds, isFromFollowedTrainer } from "./trybe-feed";

const trainer = "11111111-1111-4111-8111-111111111111";
const other = "22222222-2222-4222-8222-222222222222";
const viewer = "33333333-3333-4333-8333-333333333333";
const { rpc, from } = vi.hoisted(() => ({ rpc: vi.fn(), from: vi.fn() }));
vi.mock("@/integrations/supabase/client", () => ({ supabase: { from, rpc } }));

beforeEach(() => {
  rpc.mockReset();
  from.mockImplementation(() => {
    const query = {
      select: () => query, in: () => query, order: () => query,
      then: (done: (value: unknown) => unknown) => Promise.resolve({ data: [], error: null }).then(done),
    };
    return query;
  });
  rpc.mockReturnValue({ abortSignal: async () => ({
    data: [{ id: "authorized", author_id: trainer, official: false, text: "A readable announcement" }], error: null,
  }) });
});

it("normalizes saved trainer IDs and rejects unrelated and official posts", () => {
  expect(followedTrainerIds([trainer, other, trainer, "invalid", null, {}])).toEqual([trainer, other]);
  expect(isFromFollowedTrainer({ author_id: other }, [trainer])).toBe(false);
  expect(isFromFollowedTrainer({ author_id: null }, [trainer])).toBe(false);
  expect(isFromFollowedTrainer({ author_id: trainer, official: true }, [trainer])).toBe(false);
  expect(isFromFollowedTrainer({ author_id: trainer }, [trainer])).toBe(true);
});

it("loads following without sending client-supplied author IDs", async () => {
  const { result } = renderHook(() => usePosts(viewer, "following", [], undefined, undefined, [trainer]));
  await waitFor(() => expect(result.current.posts.map((post) => post.id)).toEqual(["authorized"]));
  expect(rpc).toHaveBeenCalledWith("read_trybe_feed", { p_owner: viewer, p_feed: "following", p_page: 0 });
});

it("loads aggregate and focused results with the same server restrictions", async () => {
  const { result } = renderHook(() =>
    usePosts(viewer, "all", ["group-members"], "focused", undefined, [trainer, "invalid"]),
  );
  await waitFor(() => expect(result.current.posts).not.toHaveLength(0));
  expect(rpc.mock.calls).toEqual([
    ["read_trybe_feed", { p_owner: viewer, p_feed: "all", p_page: 0 }],
    ["read_trybe_feed", { p_owner: viewer, p_feed: "all", p_page: 0, p_focus: "focused" }],
  ]);
});
