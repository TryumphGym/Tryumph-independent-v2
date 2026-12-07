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
      let goal = "";
      const builder = {
        select: () => builder,
        eq: (column: string, value: string) => {
          fixtures.filters.push([column, value]);
          if (column === "metric") metric = value;
          if (column === "goal_id") goal = value;
          return builder;
        },
        order: () => builder,
        limit: () => builder,
        abortSignal: async () => ({
          data: fixtures.rows.filter(
            (row) =>
              row["metric"] === metric && (!goal || row["goal_id"] === goal),
          ),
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

it("limits progress types and records to the selected goal", async () => {
  fixtures.rpc.mockClear();
  fixtures.rows = [
    {
      id: "first",
      goal_id: "walk",
      metric: "victory",
      label: "Took a walk",
      measured_on: "2026-12-03",
      value: null,
      repetitions: null,
      minutes: null,
    },
    {
      id: "second",
      goal_id: "other",
      metric: "victory",
      label: "Different goal",
      measured_on: "2026-12-03",
      value: null,
      repetitions: null,
      minutes: null,
    },
  ];
  render(
    <QueryClientProvider client={new QueryClient()}>
      <MemberProgressHistory
        userId="fixture-member"
        units="metric"
        goal={{
          id: "walk",
          title: "Walk with family",
          metrics: ["victory", "endurance"],
        }}
      />
    </QueryClientProvider>,
  );
  await screen.findByRole("heading", { name: "Progress for Walk with family" });
  expect(
    (screen.getByLabelText("Progress type") as HTMLSelectElement).value,
  ).toBe("victory");
  expect(
    screen.queryByRole("option", { name: "Weight" }),
  ).not.toBeInTheDocument();
  expect(await screen.findByText(/Took a walk/)).toBeInTheDocument();
  expect(screen.queryByText(/Different goal/)).not.toBeInTheDocument();
  fireEvent.change(screen.getByLabelText("What felt like a win?"), {
    target: { value: "Another walk" },
  });
  fireEvent.click(screen.getByRole("button", { name: "Save private entry" }));
  await waitFor(() =>
    expect(fixtures.rpc).toHaveBeenCalledWith(
      "save_member_goal_progress_entry",
      {
        p_goal: "walk",
        p_id: expect.any(String),
        p_metric: "victory",
        p_measured_on: expect.stringMatching(/^\d{4}-\d{2}-\d{2}$/),
        p_label: "Another walk",
      },
    ),
  );
  expect(fixtures.filters).toContainEqual(["goal_id", "walk"]);
});

it("reuses an identifier only for an unchanged failed progress save", async () => {
  fixtures.rows = [];
  fixtures.rpc.mockReset();
  fixtures.rpc.mockResolvedValue({ error: new Error("temporary failure") });
  render(
    <QueryClientProvider client={new QueryClient()}>
      <MemberProgressHistory userId="fixture-member" units="metric" />
    </QueryClientProvider>,
  );
  const input = screen.getByLabelText(/Energy rating/);
  const save = screen.getByRole("button", { name: "Save private entry" });
  fireEvent.change(input, { target: { value: "2" } });
  fireEvent.click(save);
  await waitFor(() => expect(fixtures.rpc).toHaveBeenCalledTimes(1));
  await waitFor(() => expect(save).toBeEnabled());
  fireEvent.click(save);
  await waitFor(() => expect(fixtures.rpc).toHaveBeenCalledTimes(2));
  await waitFor(() => expect(save).toBeEnabled());
  fireEvent.change(input, { target: { value: "4" } });
  fireEvent.click(save);
  await waitFor(() => expect(fixtures.rpc).toHaveBeenCalledTimes(3));
  await waitFor(() => expect(save).toBeEnabled());
  const calls = fixtures.rpc.mock.calls;
  expect(calls).toHaveLength(3);
  const first = calls[0]?.[1], retry = calls[1]?.[1], changed = calls[2]?.[1];
  expect(first).toBeDefined();
  expect(retry).toBeDefined();
  expect(changed).toBeDefined();
  expect(first?.["p_id"]).toBe(retry?.["p_id"]);
  expect(changed?.["p_id"]).not.toBe(first?.["p_id"]);
  expect(changed?.["p_value"]).toBe(4);
});
