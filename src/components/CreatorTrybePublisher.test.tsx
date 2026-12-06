import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import {
  cleanup,
  fireEvent,
  render,
  screen,
  waitFor,
} from "@testing-library/react";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { CreatorTrybePublisher } from "./CreatorTrybePublisher";

const api = vi.hoisted(() => ({ rpc: vi.fn() }));
vi.mock("@/integrations/supabase/client", () => ({
  supabase: { rpc: api.rpc },
}));
beforeEach(() => {
  api.rpc.mockReset();
});
afterEach(cleanup);

const mockQuery = (data: unknown) => ({
  abortSignal: async () => ({ data, error: null }),
});
const available = [
  {
    trybe_id: "first",
    name: "Public Trybe",
    public_allowed: true,
    subscribers_allowed: false,
  },
  {
    trybe_id: "second",
    name: "Private Trybe",
    public_allowed: false,
    subscribers_allowed: false,
  },
];

it("saves the draft and requires explicit confirmation before publishing to a public placement", async () => {
  api.rpc.mockImplementation((name: string) => {
    if (name === "my_creator_trybe_targets") return mockQuery(available);
    if (name === "list_creator_trybe_publications") return mockQuery([]);
    return Promise.resolve({ data: "batch-id", error: null });
  });
  render(
    <QueryClientProvider client={new QueryClient()}>
      <CreatorTrybePublisher viewer="trainer" />
    </QueryClientProvider>,
  );
  fireEvent.click(
    await screen.findByRole("checkbox", { name: "Public Trybe" }),
  );
  fireEvent.click(screen.getByRole("checkbox", { name: "Private Trybe" }));
  fireEvent.change(screen.getByLabelText("Post text"), {
    target: { value: "Synthetic announcement" },
  });
  fireEvent.change(
    screen.getByRole("combobox", { name: "Audience for Public Trybe" }),
    { target: { value: "public" } },
  );
  expect(screen.getByRole("button", { name: "Publish now" })).toBeDisabled();
  expect(
    screen.getByRole("combobox", { name: "Audience for Private Trybe" }),
  ).not.toHaveTextContent("Public");

  fireEvent.click(screen.getByRole("button", { name: "Save draft" }));
  expect(await screen.findByText("Draft saved.")).toBeInTheDocument();
  fireEvent.click(screen.getByRole("checkbox", { name: /Anyone can read/ }));
  fireEvent.click(screen.getByRole("button", { name: "Publish now" }));
  expect(
    await screen.findByText("Post published to the selected Trybes."),
  ).toBeInTheDocument();
  const saves = api.rpc.mock.calls.filter(
    ([name]) => name === "save_creator_trybe_publication",
  );
  expect(saves).toEqual([
    [
      "save_creator_trybe_publication",
      expect.objectContaining({ p_publish: false, p_confirm_public: false }),
    ],
    [
      "save_creator_trybe_publication",
      expect.objectContaining({ p_publish: true, p_confirm_public: true }),
    ],
  ]);
  expect(saves[0]![1].p_id).toBe(saves[1]![1].p_id);
  expect(saves[1]![1].p_targets).toEqual([
    { trybe: "first", audience: "public" },
    { trybe: "second", audience: "community" },
  ]);
});

it("lets the creator edit one authorized placement or select all", async () => {
  api.rpc.mockImplementation((name: string) => {
    if (name === "my_creator_trybe_targets") return mockQuery(available);
    if (name === "list_creator_trybe_publications")
      return mockQuery([
        {
          id: "batch-id",
          body: "Recent group post",
          published_at: "2026-12-04T12:00:00Z",
          placements: [
            {
              id: "public-post",
              trybe: "first",
              audience: "public",
              text: "Common original text",
              editable: true,
            },
            {
              id: "private-post",
              trybe: "second",
              audience: "community",
              text: "Common original text",
              editable: true,
            },
          ],
        },
      ]);
    return Promise.resolve({ data: 1, error: null });
  });
  render(
    <QueryClientProvider client={new QueryClient()}>
      <CreatorTrybePublisher viewer="trainer" />
    </QueryClientProvider>,
  );
  fireEvent.click(await screen.findByText("Published · Recent group post"));
  const scope = screen.getByRole("combobox", { name: "Placement to edit" });
  fireEvent.change(scope, { target: { value: "private-post" } });
  fireEvent.change(screen.getByLabelText("Updated text"), {
    target: { value: "Change private copy" },
  });
  fireEvent.click(screen.getByRole("button", { name: "Save placement edits" }));
  await waitFor(() =>
    expect(api.rpc).toHaveBeenCalledWith("edit_creator_trybe_placements", {
      p_id: "batch-id",
      p_post: "private-post",
      p_body: "Change private copy",
      p_confirm_public: false,
    }),
  );
  await screen.findByText("1 placement updated.");
  fireEvent.change(scope, { target: { value: "all" } });
  fireEvent.change(screen.getByLabelText("Updated text"), {
    target: { value: "Change both copies" },
  });
  expect(
    screen.getByRole("button", { name: "Save placement edits" }),
  ).toBeDisabled();
  fireEvent.click(screen.getByRole("checkbox", { name: /Anyone can read/ }));
  fireEvent.click(screen.getByRole("button", { name: "Save placement edits" }));
  await waitFor(() =>
    expect(api.rpc).toHaveBeenCalledWith("edit_creator_trybe_placements", {
      p_id: "batch-id",
      p_post: null,
      p_body: "Change both copies",
      p_confirm_public: true,
    }),
  );
});

it("schedules using local time and cancels the scheduled post back to draft", async () => {
  const date = "2099-01-12T10:30";
  const utc = new Date(date).toISOString();
  let scheduled = false;
  let draft = false;
  api.rpc.mockImplementation((name: string) => {
    if (name === "my_creator_trybe_targets") return mockQuery(available);
    if (name === "list_creator_trybe_publications")
      return mockQuery(
        scheduled || draft
          ? [
              {
                id: "scheduled-post",
                body: "Planned announcement",
                published_at: null,
                placements: [],
                scheduled_at: scheduled ? utc : null,
                schedule_error: null,
                targets: [{ trybe: "second", audience: "community" }],
              },
            ]
          : [],
      );
    if (name === "schedule_creator_trybe_publication") {
      scheduled = true;
      return Promise.resolve({ data: "scheduled-post", error: null });
    }
    scheduled = false;
    draft = true;
    return Promise.resolve({ error: null });
  });
  render(
    <QueryClientProvider client={new QueryClient()}>
      <CreatorTrybePublisher viewer="trainer" />
    </QueryClientProvider>,
  );
  fireEvent.click(
    await screen.findByRole("checkbox", { name: "Private Trybe" }),
  );
  fireEvent.change(screen.getByLabelText("Post text"), {
    target: { value: "Planned announcement" },
  });
  expect(screen.getByRole("button", { name: "Schedule post" })).toBeDisabled();
  fireEvent.change(screen.getByLabelText("Schedule for later (local time)"), {
    target: { value: date },
  });
  fireEvent.click(screen.getByRole("button", { name: "Schedule post" }));
  fireEvent.click(await screen.findByText("Scheduled · Planned announcement"));
  expect(api.rpc).toHaveBeenCalledWith(
    "schedule_creator_trybe_publication",
    expect.objectContaining({
      p_body: "Planned announcement",
      p_scheduled_at: utc,
      p_confirm_public: false,
    }),
  );
  fireEvent.click(screen.getByRole("button", { name: "Cancel schedule" }));
  expect(
    await screen.findByText("Draft · Planned announcement"),
  ).toBeInTheDocument();
  expect(api.rpc).toHaveBeenCalledWith("cancel_creator_trybe_schedule", {
    p_id: "scheduled-post",
  });
});
