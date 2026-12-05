import { describe, expect, it } from "vitest";
import {
  dashboardEncouragement,
  rankDashboardWorkouts,
  type DashboardWorkoutSource,
} from "./member-dashboard";
import type { WorkoutPreferences } from "./workout-preferences";

const preferences: WorkoutPreferences = {
  level: "Beginner",
  styles: ["Mobility"],
  goals: ["Improve mobility and flexibility"],
  gear: [],
  needs: [],
  quiet: false,
};
function workout(
  id: string,
  overrides: Partial<DashboardWorkoutSource> = {},
): DashboardWorkoutSource {
  return {
    id,
    title: id,
    minutes: 10,
    category: "Mobility",
    level: "Beginner",
    equipment: "No equipment",
    required_equipment: [],
    pregnancy_safe: false,
    discovery_tags: [],
    breaks: [],
    break_seconds: 0,
    ...overrides,
  };
}

describe("member home recommendations", () => {
  it("ranks personal preferences while leaving compatible alternatives discoverable", () => {
    const picks = rankDashboardWorkouts(
      [
        workout("another style", { category: "Strength" }),
        workout("too long", { minutes: 15 }),
        workout("needs gear", { required_equipment: ["Dumbbells"] }),
        workout("too advanced", { level: "Advanced" }),
        workout("profile preference"),
        workout("excluded scope", { category: "Homeschool" }),
      ],
      preferences,
      10,
    );
    expect(picks.map((row) => row.id)).toEqual([
      "profile preference",
      "another style",
    ]);
  });

  it("retains safety preferences and groups the 30+ minute library", () => {
    const long = [
      workout("short", { minutes: 20 }),
      workout("unsafe", { minutes: 30 }),
      workout("eligible", { minutes: 40, pregnancy_safe: true }),
      workout("long", { minutes: 46, pregnancy_safe: true }),
    ];
    expect(
      rankDashboardWorkouts(long, { ...preferences, pregnant: true }, 30).map(
        (row) => row.id,
      ),
    ).toEqual(["eligible", "long"]);
  });

  it("rotates encouragement by local day without changing during the same day", () => {
    expect(dashboardEncouragement(new Date(2026, 11, 4, 8))).toBe(
      dashboardEncouragement(new Date(2026, 11, 4, 18)),
    );
    expect(dashboardEncouragement(new Date(2026, 11, 4, 8))).not.toBe(
      dashboardEncouragement(new Date(2026, 11, 5, 8)),
    );
  });
});
