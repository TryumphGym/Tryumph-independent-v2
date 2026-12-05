import { expect, it } from "vitest";
import { distinctTrybePlacements } from "./trybe-feed";

it("deduplicates identical placements already visible to the viewer without merging interactions", () => {
  const authorized = [
    {
      id: "first",
      creator_publication_id: "collection",
      text: "Common text",
      likes: 3,
    },
    {
      id: "duplicate",
      creator_publication_id: "collection",
      text: "Common text",
      likes: 7,
    },
    {
      id: "individual-edit",
      creator_publication_id: "collection",
      text: "Private edit",
      likes: 1,
    },
    {
      id: "legacy-unrelated",
      creator_publication_id: null,
      text: "Common text",
      likes: 2,
    },
  ];
  expect(distinctTrybePlacements(authorized)).toEqual([
    authorized[0],
    authorized[2],
    authorized[3],
  ]);
  expect(distinctTrybePlacements([authorized[1]!])).toEqual([authorized[1]]);
});
