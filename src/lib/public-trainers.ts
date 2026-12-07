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
