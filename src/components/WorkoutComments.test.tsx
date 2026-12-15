import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { WorkoutComments } from "./WorkoutComments";

const fixture = vi.hoisted(() => ({ owner: "owner-a", read: vi.fn(), write: vi.fn(), user: vi.fn() }));
vi.mock("@/lib/community", () => ({ useUserId: () => fixture.owner }));
vi.mock("@/integrations/supabase/client", () => ({
  supabase: {
    auth: { getUser: fixture.user },
    rpc: fixture.write,
    from: (resource: string) => {
      const filters: Record<string, unknown> = {};
      const request = {
        select: () => request,
        eq: (key: string, value: unknown) => { filters[key] = value; return request; },
        in: (key: string, value: unknown) => { filters[key] = value; return request; },
        limit: () => request,
        order: () => request,
        abortSignal: (signal: AbortSignal) => fixture.read(resource, filters, signal),
      };
      return request;
    },
  },
}));

beforeEach(() => {
  vi.resetAllMocks();
  fixture.owner = "owner-a";
  fixture.user.mockImplementation(async () => ({ data: { user: { id: fixture.owner } }, error: null }));
});
afterEach(cleanup);

function display() {
  const client = new QueryClient();
  const view = () => <QueryClientProvider client={client}><WorkoutComments /></QueryClientProvider>;
  const result = render(view());
  return () => result.rerender(view());
}
const comment = { id: "comment", video_id: "video-a", author_name: "Member A", text: "Synthetic discussion", parent_id: null, hidden: false };
const owners = { data: [{ id: "video-a" }], error: null };

it("shows an unavailable queue before allowing a retry to confirm an empty one", async () => {
  fixture.read.mockResolvedValueOnce(owners)
    .mockResolvedValueOnce({ data: null, error: new Error("offline") })
    .mockResolvedValueOnce(owners)
    .mockResolvedValueOnce({ data: [], error: null });
  display();
  expect(screen.getByRole("status")).toHaveTextContent("Loading workout discussion");
  expect(await screen.findByRole("alert")).toHaveTextContent("Workout discussion unavailable.");
  expect(screen.queryByText("No comments to show.")).not.toBeInTheDocument();
  fireEvent.click(screen.getByRole("button", { name: "Retry workout discussion" }));
  expect(await screen.findByText("No comments to show.")).toBeVisible();
  expect(fixture.write).not.toHaveBeenCalled();
});

it("hides moderation tools for the next account and denies a stale action when the active identity changes", async () => {
  fixture.read.mockImplementation(async (table: string, filters: Record<string, unknown>) =>
    table === "trainer_videos" && filters["user_id"] === "owner-b"
      ? { data: [], error: null }
      : table === "trainer_videos" ? owners : { data: [comment], error: null },
  );
  const rerender = display();
  expect(await screen.findByText("Synthetic discussion")).toBeVisible();
  fireEvent.click(screen.getByText("Discussion actions"));
  fireEvent.change(screen.getByLabelText("Moderation reason"), { target: { value: "Synthetic rule" } });
  fixture.user.mockResolvedValueOnce({ data: { user: { id: "owner-b" } }, error: null });
  fireEvent.click(screen.getByRole("button", { name: "Hide", exact: true }));
  await waitFor(() => expect(screen.getByRole("alert")).toHaveTextContent("Could not complete"));
  expect(fixture.write).not.toHaveBeenCalled();
  fixture.owner = "owner-b";
  rerender();
  expect(screen.queryByText("Synthetic discussion")).not.toBeInTheDocument();
  expect(await screen.findByText("No comments to show.")).toBeVisible();
});
