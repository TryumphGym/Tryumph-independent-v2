import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";
import { TrainerFocusEditor } from "./TrainerFocusEditor";

const fixture = vi.hoisted(() => ({ owner: "trainer-a", read: vi.fn(), update: vi.fn(), user: vi.fn() }));
vi.mock("@/lib/community", () => ({ useUserId: () => fixture.owner }));
vi.mock("@/integrations/supabase/client", () => ({
  supabase: {
    auth: { getUser: fixture.user },
    from: () => {
      let owner = "";
      let patch: { focus_tags: string[] } | undefined;
      const request = {
        select: () => request,
        update: (value: { focus_tags: string[] }) => { patch = value; return request; },
        eq: (_column: string, value: string) => { owner = value; return request; },
        abortSignal: () => request,
        single: () => patch ? fixture.update(owner, patch) : fixture.read(owner),
      };
      return request;
    },
  },
}));
afterEach(() => { cleanup(); vi.resetAllMocks(); fixture.owner = "trainer-a"; });

it("waits for an authorized read, preserves selections after a failed write, and clears them on account switch", async () => {
  fixture.read.mockResolvedValueOnce({ data: null, error: new Error("unavailable") })
    .mockResolvedValue({ data: { focus_tags: [] }, error: null });
  fixture.user.mockResolvedValue({ data: { user: { id: "trainer-a" } }, error: null });
  fixture.update.mockResolvedValue({ data: null, error: new Error("unavailable") });
  const client = new QueryClient();
  const view = () => <QueryClientProvider client={client}><TrainerFocusEditor /></QueryClientProvider>;
  const page = render(view());
  expect(await screen.findByRole("alert")).toHaveTextContent("Could not load");
  expect(screen.queryByRole("button", { name: "Save focus labels" })).not.toBeInTheDocument();
  fireEvent.click(screen.getByRole("button", { name: "Retry focus labels" }));
  const save = await screen.findByRole("button", { name: "Save focus labels" });
  expect(save).toBeDisabled();
  const disclosure = screen.getByText("Content focus labels").closest("details")!;
  disclosure.open = true;
  const strength = screen.getByRole("checkbox", { name: "Strength training" });
  fireEvent.click(strength);
  fireEvent.click(save);
  expect(await screen.findByRole("alert")).toHaveTextContent("Your selections are still here");
  expect(strength).toBeChecked();
  expect(fixture.update).toHaveBeenCalledExactlyOnceWith("trainer-a", expect.objectContaining({
    focus_tags: expect.arrayContaining([expect.any(String)]),
  }));
  fixture.owner = "trainer-b";
  page.rerender(view());
  expect(await screen.findByRole("button", { name: "Save focus labels" })).toBeDisabled();
  expect(screen.queryByText(/Your selections are still here/)).not.toBeInTheDocument();
});
