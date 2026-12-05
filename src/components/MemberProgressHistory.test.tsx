import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { expect, it, vi } from "vitest";

const fixtures = vi.hoisted(() => ({
  rows: [] as Record<string, unknown>[],
  rpc: vi.fn(),
  filters: [] as [string, string][],
}));

vi.mock("@/integrations/supabase/client", () => ({
  supabase: {
    rpc: fixtures.rpc,
    from: () => {
      let metric = "";
      const builder = {
        select: () => builder,
        eq: (column: string, value: string) => {
          fixtures.filters.push([column, value]);
          if (column === "metric") metric = value;
          return builder;
        },
        order: () => builder,
        limit: () => builder,
        abortSignal: async () => ({
          data: fixtures.rows.filter((row) => row["metric"] === metric),
          error: null,
        }),
      };
      return builder;
    },
  },
}));

import { MemberProgressHistory } from "./MemberProgressHistory";

it("stores endurance in canonical units, displays the member’s units, and scopes the read", async () => {
  fixtures.rpc.mockImplementation(
    (method: string, args: Record<string, unknown>) => {
      if (method === "save_member_progress_entry") {
        fixtures.rows.push({
          id: args["p_id"],
          metric: args["p_metric"],
          label: args["p_label"],
          measured_on: args["p_measured_on"],
          value: args["p_value"],
          repetitions: args["p_repetitions"] ?? null,
          minutes: args["p_minutes"] ?? null,
        });
      }
      return Promise.resolve({ error: null });
    },
  );
  render(
    <QueryClientProvider client={new QueryClient()}>
      <MemberProgressHistory userId="fixture-member" units="us" />
    </QueryClientProvider>,
  );
  fireEvent.change(screen.getByLabelText("Progress type"), {
    target: { value: "endurance" },
  });
  fireEvent.change(screen.getByLabelText("Distance (mi)"), {
    target: { value: "2" },
  });
  fireEvent.change(screen.getByLabelText("Duration (minutes)"), {
    target: { value: "18" },
  });
  fireEvent.click(screen.getByRole("button", { name: "Save private entry" }));
  await waitFor(() =>
    expect(fixtures.rpc).toHaveBeenCalledWith("save_member_progress_entry", {
      p_id: expect.any(String),
      p_metric: "endurance",
      p_label: "",
      p_measured_on: expect.stringMatching(/^\d{4}-\d{2}-\d{2}$/),
      p_value: 3.218688,
      p_minutes: 18,
    }),
  );
  expect(
    await screen.findByText(/2 mi · 18 min · 9 min\/mi/),
  ).toBeInTheDocument();
  expect(fixtures.filters).toContainEqual(["user_id", "fixture-member"]);
  expect(fixtures.filters).toContainEqual(["metric", "endurance"]);
});
