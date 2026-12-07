import { createFileRoute } from "@tanstack/react-router";
import { z } from "zod";
import { ProgramCatalog } from "@/components/ProgramCatalog";
export const Route = createFileRoute("/programs/")({
  head: () => ({ meta: [{ title: "Workout Programs — Tryumph Gym" }] }),
  validateSearch: z.object({ trainer: z.string().uuid().optional().catch(undefined) }),
  component: ProgramsDirectory,
});

function ProgramsDirectory() {
  const { trainer } = Route.useSearch();
  return <ProgramCatalog initialTrainer={trainer} />;
}
