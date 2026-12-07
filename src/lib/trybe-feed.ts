import { z } from "zod";
import { isPrivateTrybe } from "./data";

export function inTrybeFeed(
  trybeId: string,
  selected: string,
  joined: readonly string[],
) {
  if (isPrivateTrybe(trybeId) && !joined.includes(trybeId)) return false;
  return selected === "all" ? joined.includes(trybeId) : trybeId === selected;
}

export function distinctTrybePlacements<
  T extends { creator_publication_id?: string | null; text: string },
>(posts: T[]) {
  const shown = new Set<string>();
  return posts.filter((post) => {
    if (!post.creator_publication_id) return true;
    const placement = JSON.stringify([post.creator_publication_id, post.text]);
    if (shown.has(placement)) return false;
    shown.add(placement);
    return true;
  });
}

const trainerId = z.string().uuid();

export function followedTrainerIds(followed: unknown): string[] {
  if (!Array.isArray(followed)) return [];
  return [...new Set(followed.flatMap((value) => {
    const result = trainerId.safeParse(value);
    return result.success ? [result.data.toLowerCase()] : [];
  }))];
}

export function isFromFollowedTrainer(
  post: { author_id: string | null; official?: boolean },
  followed: readonly string[],
) {
  return post.official !== true && post.author_id !== null && followed.includes(post.author_id);
}
