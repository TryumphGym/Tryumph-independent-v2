// @vitest-environment jsdom
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { CreatorPerks, TryumphSchool } from "./CreatorBusiness";

const state = vi.hoisted(() => ({ owner: "first", read: vi.fn() }));
vi.mock("@/lib/community", () => ({ useUserId: () => state.owner }));
vi.mock("@/integrations/supabase/client", () => ({
  supabase: {
    from: (table: string) => {
      const builder = {
        select: () => builder, eq: () => builder, order: () => builder,
        abortSignal: (signal: AbortSignal) => state.read(table, signal),
      };
      return builder;
    },
  },
}));

beforeEach(() => { state.owner = "first"; state.read.mockReset(); });
afterEach(cleanup);
const empty = { error: null, data: [] };

it.each([
  { Component: CreatorPerks, table: "creator_perks", retry: "Retry Creator Perks", emptyText: "No published partner offers are available to your account." },
  { Component: TryumphSchool, table: "school_tutorials", retry: "Retry tutorials", emptyText: "No published tutorials yet." },
])("only reports an empty $table read after successful retry", async ({ Component, table, retry, emptyText }) => {
  let finish!: (result: unknown) => void;
  let first = true;
  state.read.mockImplementation((name: string) => {
    if (name !== table || !first) return Promise.resolve(empty);
    first = false;
    return new Promise((resolve) => { finish = resolve; });
  });
  const client = new QueryClient();
  render(<QueryClientProvider client={client}><Component /></QueryClientProvider>);
  expect(await screen.findByRole("status")).toHaveTextContent("Loading");
  expect(screen.queryByText(emptyText)).not.toBeInTheDocument();
  await act(async () => finish({ data: null, error: "fixture offline" }));
  expect(await screen.findByRole("alert")).toBeVisible();
  expect(screen.queryByText(emptyText)).not.toBeInTheDocument();
  fireEvent.click(screen.getByRole("button", { name: retry }));
  expect(await screen.findByText(emptyText)).toBeVisible();
});

it("aborts the previous trainer's perk reads on account switch", async () => {
  let previous: AbortSignal | undefined;
  state.read.mockImplementation((table: string, signal: AbortSignal) => {
    if (state.owner === "first") {
      if (table === "creator_perks") previous = signal;
      return new Promise(() => {});
    }
    return Promise.resolve(empty);
  });
  const client = new QueryClient();
  const tree = () => <QueryClientProvider client={client}><CreatorPerks /></QueryClientProvider>;
  const ui = render(tree());
  expect(await screen.findByRole("status")).toBeVisible();
  state.owner = "second";
  ui.rerender(tree());
  expect(previous?.aborted).toBe(true);
  expect(await screen.findByText("No published partner offers are available to your account.")).toBeVisible();
});
