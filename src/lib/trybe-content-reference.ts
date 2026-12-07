import { z } from "zod";

const contentKind = z.enum(["workout", "program", "live", "trainer"]);
export const contentId = z.string().uuid();
export type TrybeContentReference = { kind: z.infer<typeof contentKind>; id: string };

export function trybeContentReference(kind: unknown, id: unknown): TrybeContentReference | null {
  const parsedKind = contentKind.safeParse(kind);
  const parsedId = contentId.safeParse(id);
  return parsedKind.success && parsedId.success
    ? { kind: parsedKind.data, id: parsedId.data.toLowerCase() }
    : null;
}

export function parseTrybeContentLink(value: string, origin: string) {
  try {
    const url = new URL(value.trim(), origin);
    if (url.origin !== origin || url.username || url.password || url.hash) return null;
    if (!url.search && url.pathname.startsWith("/programs/")) {
      return trybeContentReference("program", url.pathname.slice("/programs/".length));
    }
    if (!url.search && url.pathname.startsWith("/trainers/")) return trybeContentReference("trainer",url.pathname.slice("/trainers/".length));
    const entries = [...url.searchParams.entries()];
    if (entries.length !== 1) return null;
    const [key, id] = entries[0]!;
    if (url.pathname === "/on-demand" && key === "v") return trybeContentReference("workout", id);
    if (url.pathname === "/live" && key === "classId") return trybeContentReference("live", id);
    return null;
  } catch {
    return null;
  }
}

/** Canonical internal destinations only; never includes credentials, fragments or private preview data. */
export function canonicalMessageContentLink(value: string, origin: string): string | null {
  const reference = parseTrybeContentLink(value, origin);
  if (reference) {
    switch (reference.kind) {
      case "workout": return "/on-demand?v=" + reference.id;
      case "program": return "/programs/" + reference.id;
      case "live": return "/live?classId=" + reference.id;
      case "trainer": return "/trainers/" + reference.id;
    }
  }
  try {
    const url = new URL(value.trim(), origin);
    if (url.origin !== origin || url.username || url.password || url.search || url.hash) return null;
    const trainer = /^\/trainers\/([a-f0-9-]{36})$/i.exec(url.pathname)?.[1];
    const id = contentId.safeParse(trainer);
    return id.success ? "/trainers/" + id.data.toLowerCase() : null;
  } catch {
    return null;
  }
}
