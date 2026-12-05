import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { fireEvent, render, screen } from "@testing-library/react";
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
