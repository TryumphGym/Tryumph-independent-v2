import type { TrainerAchievementId } from "./trainer-achievements";

export type PublicTrainer = {
  focus_tags?: string[];
  services?: string[];
  id: string;
  name: string;
  bio: string;
  experienceYears?: number | null;
  specialties: string[];
  website: string | null;
  instagram: string | null;
  rate: number;
  qualifications: string[];
  avatarUrl: string | null;
  achievements?: TrainerAchievementId[];
};

/** Unverified, optional self-reported years of fitness coaching. Invalid values stay unavailable. */
export function publicTrainerExperience(value:unknown):number|null {
  return typeof value==="number" && Number.isInteger(value) && value>=0 && value<=80 ? value : null;
}
export function trainerExperienceLabel(years:number|null|undefined):string {
  const n=publicTrainerExperience(years);
  return n===null?"Not provided":n===0?"Less than one year":n===1?"1 year":n+" years";
}

/** Treat malformed public directory responses as unavailable rather than rendering partial data. */
export function isPublicTrainerDirectory(value: unknown): value is {trainers: PublicTrainer[]} {
  if (!value || typeof value !== "object" || !("trainers" in value) || !Array.isArray(value.trainers)) return false;
  const strings = (input: unknown): input is string[] => Array.isArray(input) && input.every(item => typeof item === "string");
  return value.trainers.every((row: unknown) => {
    if (!row || typeof row !== "object") return false;
    const t = row as Record<string, unknown>;
    return typeof t["id"] === "string" && t["id"].length > 0 && typeof t["name"] === "string" && typeof t["bio"] === "string"
      && strings(t["specialties"]) && strings(t["qualifications"])
      && typeof t["rate"] === "number" && Number.isFinite(t["rate"]) && t["rate"] >= 0
      && (t["services"] === undefined || strings(t["services"]))
      && (t["focus_tags"] == null || strings(t["focus_tags"]))
      && (t["avatarUrl"] == null || typeof t["avatarUrl"] === "string")
      && (t["website"] == null || typeof t["website"] === "string")
      && (t["instagram"] == null || typeof t["instagram"] === "string")
      && (t["achievements"] === undefined || strings(t["achievements"]));
  });
}
