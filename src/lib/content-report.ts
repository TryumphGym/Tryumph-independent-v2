export const contentReportReasons = [
  "inappropriate_content", "harassment", "unsafe_fitness_advice",
  "misrepresentation", "spam", "other",
] as const;
export type ContentReportReason = (typeof contentReportReasons)[number];
