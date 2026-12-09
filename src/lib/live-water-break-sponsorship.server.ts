import { z } from "zod";
import {
  liveWaterBreakActor,
  liveWaterBreaksEnabled,
} from "./live-water-break.server";
import { runtimeEnv } from "./runtime-env.server";

const creative = z.object({
  id: z.uuid(),
  title: z.string().min(1),
  url: z.url().refine((value) => {
    const url = new URL(value);
    return url.protocol === "https:" && !url.username && !url.password;
  }),
  kind: z.enum(["image", "video"]),
  durationSeconds: z.number().int().min(1).max(30),
  expiresAt: z.iso.datetime({ offset: true }),
});

interface LiveSponsorProvider {
  issue(): Promise<z.infer<typeof creative> | null>;
  record(slot: string, signal: "impression" | "complete"): Promise<boolean>;
}

// Adapters operate on an admitted placement. They never receive fitness, camera, or health data.
export async function liveSponsorship(
  actor: string,
  placement: { sessionId: string; breakId: string },
): Promise<LiveSponsorProvider | null> {
  if (
    !liveWaterBreaksEnabled() ||
    runtimeEnv("LIVE_CLASS_WATER_BREAK_ADS_ENABLED") !== "true"
  )
    return null;

  const { database, scope } = await liveWaterBreakActor(
    actor,
    placement.sessionId,
  );
  const identifiers = { ...scope, p_break: placement.breakId };
  return {
    async issue() {
      const { data, error } = await database.rpc(
        "issue_live_sponsor_slot",
        identifiers,
      );
      return error ? null : (creative.safeParse(data).data ?? null);
    },
    async record(slot, signal) {
      const { data, error } = await database.rpc(
        "record_live_sponsor_delivery",
        {
          ...identifiers,
          p_slot: slot,
          p_event: signal,
        },
      );
      return !error && data === true;
    },
  };
}
