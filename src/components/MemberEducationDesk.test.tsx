import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { fireEvent, render, screen } from "@testing-library/react";
import { expect, it, vi } from "vitest";
import { MemberEducationDesk } from "./MemberEducation";

const rpc = vi.hoisted(() => vi.fn());
vi.mock("@/integrations/supabase/client", () => ({ supabase: { rpc } }));

it("fails closed on a malformed desk and clears the open draft on identity change", async () => {
  const client = new QueryClient({
    defaultOptions: { queries: { retry: false } },
  });
  rpc.mockReturnValue({ abortSignal: async () => ({ data: [], error: null }) });
  const view = (userId: string) => (
    <QueryClientProvider client={client}>
      <MemberEducationDesk userId={userId} editorView />
    </QueryClientProvider>
  );
  const rendered = render(view("first"));
  await screen.findByRole("alert");
  expect(
    screen.queryByRole("button", { name: "Create resource draft" }),
  ).toBeNull();
  rpc.mockReturnValue({
    abortSignal: async () => ({
      data: { editor: true, reviewer: false, items: [] },
      error: null,
    }),
  });
  fireEvent.click(
    screen.getByRole("button", { name: "Retry review workspace" }),
  );
  fireEvent.click(
    await screen.findByRole("button", { name: "Create resource draft" }),
  );
  expect(screen.getByRole("button", { name: "Cancel" })).toBeVisible();
  rendered.rerender(view("second"));
  await screen.findByRole("button", { name: "Create resource draft" });
  expect(screen.queryByRole("button", { name: "Cancel" })).toBeNull();
});

it("offers goal-related topics without making requests until selected and clears selection when the account changes", async () => {
  const { MemberEducation } = await import("./MemberEducation");
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  rpc.mockClear();
  rpc.mockReturnValue({ abortSignal: async () => ({ data: [], error: null }) });
  const view = (userId: string, goals: string[]) => (
    <QueryClientProvider client={client}><MemberEducation userId={userId} goals={goals} /></QueryClientProvider>
  );
  const rendered = render(view("first", ["Build strength", "Build muscle & tone", "a private note"]));
  const tip = screen.getByRole("button", { name: "Strength and muscle" });
  expect(rpc).not.toHaveBeenCalled();
  fireEvent.click(tip);
  await screen.findByRole("status", { name: "" });
  expect(rpc).toHaveBeenCalledExactlyOnceWith("read_member_education", { p_topic: "strength" });
  rendered.rerender(view("second", ["Build a habit"]));
  expect(screen.queryByRole("button", { name: "Strength and muscle" })).toBeNull();
  expect(screen.getByRole("combobox", { name: "Choose a topic" })).toHaveValue("");
  expect(screen.getByRole("button", { name: "Consistency" })).toHaveAttribute("aria-pressed", "false");
});
