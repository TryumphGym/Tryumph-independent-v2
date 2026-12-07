import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { expect, it, vi } from "vitest";

const mock = vi.hoisted(() => ({ from: vi.fn() }));
vi.mock("@/integrations/supabase/client", () => ({ supabase: mock }));

import { MemberFitnessGoals } from "./MemberFitnessGoals";

it("handles the goal lifecycle and isolates the next account", async () => {
  type Goal = {
    id: string;
    title: string;
    completed: boolean;
    metrics: string[];
  };
  const accounts: Record<string, Goal[]> = { owner: [], other: [] };
  let rejectNextInsert = true;
  const ids: string[] = [];
  mock.from.mockImplementation(() => {
    let account = "";
    let goalId = "";
    let action: "read" | "update" | "delete" = "read";
    let patch: Partial<Goal> = {};
    const query = {
      select: () => query,
      eq: (column: string, value: string) => {
        if (column === "user_id") account = value;
        if (column === "id") goalId = value;
        if (action === "delete" && column === "id") {
          accounts[account] = accounts[account]!.filter(
            (goal) => goal.id !== goalId,
          );
          return Promise.resolve({ error: null });
        }
        return query;
      },
      order: () => query,
      abortSignal: async () => ({
        data: accounts[account]!.map((goal) => ({ ...goal })),
        error: null,
      }),
      upsert: async (entry: {
        id: string;
        title: string;
        user_id: string;
        metrics: string[];
      }) => {
        ids.push(entry.id);
        if (rejectNextInsert) {
          rejectNextInsert = false;
          return { error: new Error("Synthetic retry") };
        }
        accounts[entry.user_id]!.push({
          id: entry.id,
          title: entry.title,
          completed: false,
          metrics: entry.metrics,
        });
        return { error: null };
      },
      update: (changes: Partial<Goal>) => {
        action = "update";
        patch = changes;
        return query;
      },
      single: async () => {
        const row = accounts[account]!.find((goal) => goal.id === goalId);
        if (row && action === "update") Object.assign(row, patch);
        return { error: row ? null : new Error("Missing goal") };
      },
      delete: () => {
        action = "delete";
        return query;
      },
    };
    return query;
  });
  const client = new QueryClient();
  const view = (userId: string) => (
    <QueryClientProvider client={client}>
      <MemberFitnessGoals key={userId} userId={userId} />
    </QueryClientProvider>
  );
  const { rerender, unmount } = render(view("owner"));
  await screen.findByText("No fitness goals yet.");
  fireEvent.change(screen.getByLabelText("New goal"), {
    target: { value: "Walk with family" },
  });
  fireEvent.click(screen.getByRole("checkbox", { name: "Strength" }));
  fireEvent.click(screen.getByRole("button", { name: "Add goal" }));
  await screen.findByRole("alert");
  fireEvent.click(screen.getByRole("button", { name: "Add goal" }));
  await screen.findByText("Walk with family");
  expect(ids[0]).toBe(ids[1]);
  expect(screen.getByText(/Tracking Strength/)).toBeInTheDocument();
  fireEvent.click(
    screen.getByRole("button", { name: "Edit Walk with family" }),
  );
  fireEvent.change(screen.getByLabelText("Edit goal", { exact: true }), {
    target: { value: "Daily walk" },
  });
  fireEvent.click(screen.getByRole("button", { name: "Save changes" }));
  await screen.findByText("Daily walk");
  fireEvent.click(screen.getByRole("button", { name: "Complete Daily walk" }));
  await screen.findByText("Completed", { exact: true });
  fireEvent.click(screen.getByRole("button", { name: "Reopen Daily walk" }));
  await screen.findByText("In progress", { exact: true });
  rerender(view("other"));
  expect(screen.queryByText("Daily walk")).not.toBeInTheDocument();
  await screen.findByText("No fitness goals yet.");
  rerender(view("owner"));
  await screen.findByText("Daily walk");
  const confirmation = vi.spyOn(window, "confirm").mockReturnValue(true);
  try {
    fireEvent.click(screen.getByRole("button", { name: "Delete Daily walk" }));
    await waitFor(() =>
      expect(screen.queryByText("Daily walk")).not.toBeInTheDocument(),
    );
  } finally {
    confirmation.mockRestore();
    unmount();
    client.clear();
  }
});

it("adds, completes and removes a private milestone within its selected goal", async () => {
  let row:
    | {
        id: string;
        user_id: string;
        goal_id: string;
        title: string;
        completed: boolean;
      }
    | undefined;
  const upsert = vi.fn(async (values: NonNullable<typeof row>) => {
    row = { ...values, completed: false };
    return { error: null };
  });
  mock.from.mockImplementation((table: string) => {
    let operation = "";
    let completed = false;
    const scoped: Record<string, string> = {};
    const query = {
      select: () => query,
      eq: (column: string, value: string) => {
        scoped[column] = value;
        return query;
      },
      order: () => query,
      upsert,
      update: (data: { completed: boolean }) => {
        operation = "update";
        completed = data.completed;
        return query;
      },
      delete: () => {
        operation = "delete";
        return query;
      },
      single: async () => {
        if (
          scoped["user_id"] !== "owner" ||
          scoped["goal_id"] !== "walk" ||
          scoped["id"] !== row?.id ||
          !row
        ) {
          return { error: new Error("Unexpected scope") };
        }
        if (operation === "delete") row = undefined;
        else if (operation === "update") row.completed = completed;
        return { error: null };
      },
      abortSignal: async () => ({
        data:
          table === "member_fitness_goals"
            ? [
                {
                  id: "walk",
                  title: "Walk with family",
                  completed: false,
                  metrics: [],
                },
              ]
            : row &&
                row.user_id === scoped["user_id"] &&
                row.goal_id === scoped["goal_id"]
              ? [row]
              : [],
        error: null,
      }),
    };
    return query;
  });
  const client = new QueryClient();
  const { unmount } = render(
    <QueryClientProvider client={client}>
      <MemberFitnessGoals userId="owner" />
    </QueryClientProvider>,
  );
  fireEvent.click(
    await screen.findByRole("button", {
      name: "Open milestones for Walk with family",
    }),
  );
  await screen.findByText("No milestones yet.");
  fireEvent.change(screen.getByLabelText("New milestone"), {
    target: { value: "Walk past the park" },
  });
  fireEvent.click(screen.getByRole("button", { name: "Add milestone" }));
  const milestone = await screen.findByRole("checkbox", {
    name: "Walk past the park",
  });
  expect(upsert).toHaveBeenCalledWith(
    expect.objectContaining({
      user_id: "owner",
      goal_id: "walk",
      title: "Walk past the park",
    }),
    { onConflict: "user_id,goal_id,id", ignoreDuplicates: true },
  );
  fireEvent.click(milestone);
  await waitFor(() => expect(milestone).toBeChecked());
  const confirmation = vi.spyOn(window, "confirm").mockReturnValue(true);
  try {
    fireEvent.click(
      screen.getByRole("button", {
        name: "Delete milestone Walk past the park",
      }),
    );
    await screen.findByText("No milestones yet.");
  } finally {
    confirmation.mockRestore();
    unmount();
    client.clear();
  }
});
