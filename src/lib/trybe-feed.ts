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
