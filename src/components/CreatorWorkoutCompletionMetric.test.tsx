import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { expect, it, vi } from "vitest";
import { CreatorWorkoutCompletionMetric } from "./CreatorWorkoutCompletionMetric";

const fixtures = vi.hoisted(() => ({ rpc: vi.fn() }));
vi.mock("@/integrations/supabase/client", () => ({
  supabase: { rpc: fixtures.rpc },
}));

it("offers only prior UTC months and requests a canonical month for the trainer", async () => {
  fixtures.rpc.mockReturnValue({
    abortSignal: () =>
      Promise.resolve({ data: { completions: 10 }, error: null }),
  });
  const client = new QueryClient({
    defaultOptions: { queries: { retry: false } },
  });
  const current = new Date();
  const previous = new Date(
    Date.UTC(current.getUTCFullYear(), current.getUTCMonth() - 1, 1),
  )
    .toISOString()
    .slice(0, 10);
  render(
    <QueryClientProvider client={client}>
      <CreatorWorkoutCompletionMetric owner="trainer" />
    </QueryClientProvider>,
  );
  const select = screen.getByLabelText<HTMLSelectElement>(
    "Completed UTC calendar month",
  );
  expect(select.options).toHaveLength(12);
  expect(select).toHaveValue(previous);
  expect(
    [...select.options].every(
      (option) => option.value.endsWith("-01") && option.value <= previous,
    ),
  ).toBe(true);
  expect(await screen.findByText("At least 10")).toBeInTheDocument();
  expect(fixtures.rpc).toHaveBeenCalledWith(
    "creator_workout_completion_metric",
    { p_owner: "trainer", p_month: previous },
  );
  const selected = select.options[1]!.value;
  fireEvent.change(select, { target: { value: selected } });
  await waitFor(() =>
    expect(fixtures.rpc).toHaveBeenLastCalledWith(
      "creator_workout_completion_metric",
      { p_owner: "trainer", p_month: selected },
    ),
  );
});
