import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { fireEvent, render, screen } from "@testing-library/react";
import { expect, it, vi } from "vitest";
import { CreatorWorkoutSearchStarts } from "./CreatorWorkoutSearchStarts";

const { rpc } = vi.hoisted(() => ({ rpc: vi.fn() }));
vi.mock("@/integrations/supabase/client", () => ({ supabase: { rpc } }));

it("retries the scoped search report and preserves a suppressed cohort", async () => {
  const client = new QueryClient();
  rpc.mockReturnValueOnce({
    abortSignal: async () => ({ data: null, error: new Error("unavailable") }),
  }).mockReturnValueOnce({
    abortSignal: async () => ({ data: null, error: null }),
  });
  render(
    <QueryClientProvider client={client}>
      <CreatorWorkoutSearchStarts accountId="trainer" days={30} />
    </QueryClientProvider>,
  );
  expect(await screen.findByRole("alert")).toHaveTextContent("unavailable");
  fireEvent.click(screen.getByRole("button", { name: "Retry search playback report" }));
  expect(await screen.findByText("Insufficient data")).toBeInTheDocument();
  expect(rpc).toHaveBeenCalledTimes(2);
  expect(rpc).toHaveBeenLastCalledWith("creator_public_workout_search_starts", { p_days: 30 });
});
