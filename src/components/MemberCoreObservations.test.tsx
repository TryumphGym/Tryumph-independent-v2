import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({ from: vi.fn() }));
vi.mock("@/integrations/supabase/client", () => ({ supabase: mocks }));
import { MemberCoreObservations } from "./MemberCoreObservations";

it("loads on demand and clears private observations when the active account changes", async () => {
  const queryClient = new QueryClient();
  const rows = [
    {
      id: "observation",
      observed_on: "2026-12-03",
      method: "Self-observation",
      above_cm: 1,
      at_cm: 2,
      below_cm: null,
      notes: "Private note",
    },
  ];
  mocks.from.mockImplementation(() => {
    let owner = "";
    const query = {
      select: () => query,
      eq: (_column: string, value: string) => {
        owner = value;
        return query;
      },
      order: () => query,
      limit: () => query,
      abortSignal: async () => ({
        data: owner === "first" ? rows : [],
        error: null,
      }),
    };
    return query;
  });
  const view = (id: string) => (
    <QueryClientProvider client={queryClient}>
      <MemberCoreObservations key={id} userId={id} />
    </QueryClientProvider>
  );
  const { rerender, unmount } = render(view("first"));
  const open = () => {
    const details = screen
      .getByText("Private diastasis recti observations")
      .closest("details")!;
    details.open = true;
    fireEvent(details, new Event("toggle"));
  };
  expect(mocks.from).not.toHaveBeenCalled();
  open();
  await screen.findByText("Private note");
  rerender(view("second"));
  expect(screen.queryByText("Private note")).not.toBeInTheDocument();
  open();
  await screen.findByText("No observations yet.");
  unmount();
  queryClient.clear();
});

it("writes and displays separately labeled optional observations", async () => {
  const queryClient = new QueryClient();
  const optional = {
    symptoms_discomfort: "Synthetic symptoms",
    strength_stability: "Synthetic stability",
    doming_coning: "Synthetic observation",
    breathing_exercise_progress: "Synthetic exercise notes",
    healthcare_professional_notes: "Synthetic notes from a professional",
  };
  const upsert = vi.fn(async () => ({ error: null }));
  mocks.from.mockImplementation(() => {
    const query = {
      select: () => query,
      eq: () => query,
      order: () => query,
      limit: () => query,
      upsert,
      abortSignal: async () => ({
        data: upsert.mock.calls.length
          ? [
              {
                id: "observation",
                observed_on: "2026-12-03",
                method: "Self-observation",
                above_cm: null,
                at_cm: null,
                below_cm: null,
                notes: "",
                ...optional,
              },
            ]
          : [],
        error: null,
      }),
    };
    return query;
  });
  const { unmount } = render(
    <QueryClientProvider client={queryClient}>
      <MemberCoreObservations userId="first" />
    </QueryClientProvider>,
  );
  const details = screen
    .getByText("Private diastasis recti observations")
    .closest("details")!;
  details.open = true;
  fireEvent(details, new Event("toggle"));
  await screen.findByText("No observations yet.");
  fireEvent.change(screen.getByLabelText("Measurement method"), {
    target: { value: "Self-observation" },
  });
  for (const [label, value] of [
    ["Symptoms and discomfort", optional.symptoms_discomfort],
    ["Core strength and stability", optional.strength_stability],
    ["Doming or coning", optional.doming_coning],
    [
      "Breathing and core exercise progress",
      optional.breathing_exercise_progress,
    ],
    [
      "Notes from a qualified healthcare professional",
      optional.healthcare_professional_notes,
    ],
  ]) {
    fireEvent.change(screen.getByLabelText(`${label} (optional)`), {
      target: { value },
    });
  }
  fireEvent.submit(
    screen.getByRole("button", { name: "Save observation" }).closest("form")!,
  );
  await waitFor(() =>
    expect(upsert).toHaveBeenCalledWith(
      expect.objectContaining({ user_id: "first", ...optional }),
      { onConflict: "user_id,id", ignoreDuplicates: true },
    ),
  );
  for (const value of Object.values(optional)) await screen.findByText(value);
  unmount();
  queryClient.clear();
});
