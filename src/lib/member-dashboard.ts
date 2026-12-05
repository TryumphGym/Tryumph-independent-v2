import { gearOf } from "@/lib/data";
import { goalScore } from "@/lib/fitness-goals";
import { isLaunchWorkout } from "@/lib/launch";
import {
  isSafetyCompatible,
  type WorkoutPreferences,
} from "@/lib/workout-preferences";
import type { Tables } from "@/integrations/supabase/types";

export const dashboardTimeOptions = [5, 10, 15, 20, 30] as const;
export type DashboardTime = (typeof dashboardTimeOptions)[number];
export type DashboardWorkoutSource = Pick<
  Tables<"public_workout_catalog">,
  | "id"
  | "title"
  | "minutes"
  | "category"
  | "level"
  | "equipment"
  | "required_equipment"
  | "pregnancy_safe"
  | "discovery_tags"
  | "breaks"
  | "break_seconds"
> & Partial<Pick<Tables<"public_workout_catalog">, "modification_notes">>;
export type DashboardWorkout = {
  id: string;
  title: string;
  category: string;
  minutes: number;
  breaks: number[];
  break_seconds: number;
  modification_notes: string | null;
};

const encouragement = [
  "Showing up is enough for today.",
  "A few minutes for yourself count.",
  "There is room to begin again whenever you’re ready.",
  "Make today’s workout fit your life.",
  "Start at the pace that feels right for you.",
];

export function dashboardEncouragement(date = new Date()) {
  const day =
    Date.UTC(date.getFullYear(), date.getMonth(), date.getDate()) / 86_400_000;
  return encouragement[
    ((day % encouragement.length) + encouragement.length) % encouragement.length
  ];
}

export function rankDashboardWorkouts(
  rows: readonly DashboardWorkoutSource[],
  preferences: WorkoutPreferences,
  time: DashboardTime,
): DashboardWorkout[] {
  const levels = ["Beginner", "Intermediate", "Advanced"];
  const memberLevel = levels.indexOf(preferences.level);
  return rows
    .flatMap((row) => {
      if (
        !row.id ||
        !row.title ||
        !row.category ||
        !row.level ||
        !row.minutes ||
        row.minutes < 1 ||
        (time === 30 ? row.minutes < 30 : row.minutes > time)
      )
        return [];
      const equipment = row.equipment ?? "";
      const workout = {
        category: row.category,
        level: row.level,
        equipment,
        pregnancySafe: row.pregnancy_safe === true,
        postpartum:
          row.level === "Postpartum" ||
          Boolean(row.discovery_tags?.includes("postpartum")),
      };
      if (
        !isLaunchWorkout(workout) ||
        !isSafetyCompatible(workout, preferences)
      )
        return [];
      const workoutLevel = levels.indexOf(row.level);
      if (memberLevel >= 0 && workoutLevel > memberLevel) return [];
      const required = row.required_equipment ?? gearOf(equipment);
      if (
        !required.every(
          (gear) => gear === "No equipment" || preferences.gear.includes(gear),
        )
      )
        return [];

      const score =
        3 * goalScore(workout, preferences.goals ?? []) +
        4 * Number(preferences.styles.includes(row.category)) +
        2 * Number(row.level === preferences.level) -
        Math.abs(row.minutes - time) / 5;
      return [
        {
          id: row.id,
          title: row.title,
          category: row.category,
          minutes: row.minutes,
          breaks: row.breaks ?? [],
          break_seconds: row.break_seconds ?? 0,
          modification_notes: row.modification_notes ?? null,
          score,
        },
      ];
    })
    .sort((a, b) => b.score - a.score)
    .map(({ score: _score, ...workout }) => workout);
}
