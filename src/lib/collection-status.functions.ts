import { createServerFn } from "@tanstack/react-start";

export const getCollectionStatus = createServerFn({ method: "GET" }).handler(async () => {
  const { newCollectionPaused } = await import("./commerce-hold.server");
  return { paused: newCollectionPaused("wallet") };
});
