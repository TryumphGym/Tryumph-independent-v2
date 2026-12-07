import { z } from "zod";
import { inspectCommunityImage, stripWebpMetadata } from "./community-images";

export const progressPhotoOriginalLimit = 8 * 1024 * 1024;
export const progressPhotoStoredLimit = 2 * 1024 * 1024;
export const progressPhotoMaxDimension = 1440;
export const progressPhotoAngles = [
  "unspecified",
  "front",
  "side",
  "back",
] as const;

export const progressPhotoIdentity = z.object({
  id: z
    .string()
    .uuid()
    .refine((value) => value === value.toLowerCase()),
  takenOn: z.iso.date().refine((value) => value >= "1900-01-01"),
  angle: z.enum(progressPhotoAngles),
});
export type ProgressPhotoIdentity = z.infer<typeof progressPhotoIdentity>;

export function progressPhotoKey(photo: ProgressPhotoIdentity) {
  return `${photo.takenOn}_${photo.angle}_${photo.id}.webp`;
}

export function parseProgressPhotoKey(
  name: string,
): ProgressPhotoIdentity | null {
  const [takenOn, angle, filename, ...extra] = name.split("_");
  if (!takenOn || !angle || !filename?.endsWith(".webp") || extra.length)
    return null;
  const result = progressPhotoIdentity.safeParse({
    takenOn,
    angle,
    id: filename.slice(0, -5),
  });
  return result.success ? result.data : null;
}

export function cleanProgressPhoto(bytes: Uint8Array) {
  if (
    bytes.length > progressPhotoStoredLimit ||
    inspectCommunityImage(bytes).type !== "image/webp"
  ) {
    throw new Error("Use a still WebP photo up to 2 MB.");
  }
  const sanitized = stripWebpMetadata(bytes);
  const view = new DataView(
    sanitized.buffer,
    sanitized.byteOffset,
    sanitized.byteLength,
  );
  let frame: Uint8Array | undefined;
  const chunks: Uint8Array[] = [];
  for (let offset = 12; offset + 8 <= sanitized.length;) {
    const name = new TextDecoder().decode(
      sanitized.subarray(offset, offset + 4),
    );
    const size = view.getUint32(offset + 4, true);
    const end = offset + 8 + size + (size % 2);
    if (end > sanitized.length) throw new Error("Invalid WebP photo.");
    const chunk = sanitized.slice(offset, end);
    if (name === "VP8 " || name === "VP8L") {
      if (frame) throw new Error("Use a single still photo.");
      frame = chunk;
      chunks.push(chunk);
    } else if (name === "VP8X" && offset === 12 && size === 10) {
      // Drop ICC profile signaling as the profile chunk is omitted below.
      chunk[8] = chunk[8]! & ~0x20;
      chunks.push(chunk);
    } else if (name === "ALPH") {
      chunks.push(chunk);
    } else if (name !== "ICCP") {
      throw new Error("Invalid metadata in WebP photo.");
    }
    offset = end;
  }
  if (!frame) throw new Error("Invalid WebP photo.");
  function pack(parts: Uint8Array[]) {
    const result = new Uint8Array(
      12 + parts.reduce((length, part) => length + part.length, 0),
    );
    result.set(sanitized.subarray(0, 12));
    new DataView(result.buffer).setUint32(4, result.length - 8, true);
    let position = 12;
    for (const part of parts) {
      result.set(part, position);
      position += part.length;
    }
    return result;
  }
  const actual = inspectCommunityImage(pack([frame]));
  const cleaned = pack(chunks);
  const declared = inspectCommunityImage(cleaned);
  if (
    Math.max(actual.width, actual.height, declared.width, declared.height) >
    progressPhotoMaxDimension
  ) {
    throw new Error("Resize the photo before uploading.");
  }
  return cleaned;
}

export const progressPhotoMeasurementKinds=["weight_lb","weight_kg","waist_in","waist_cm"] as const;
export const progressPhotoAnnotation=z.object({
 note:z.string().trim().max(2000),
 measurement:z.object({kind:z.enum(progressPhotoMeasurementKinds),value:z.number().positive().max(2000).refine(v=>Math.abs(v*100-Math.round(v*100))<0.000001)}).nullable(),
});
export type ProgressPhotoAnnotation=z.infer<typeof progressPhotoAnnotation>;
