import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { beforeEach, expect, it, vi } from "vitest";
import { WorkoutFocusEditor } from "./WorkoutFocusEditor";

const api = vi.hoisted(() => ({
  read: vi.fn(),
  write: vi.fn(),
  filters: [] as [string, unknown][],
}));
vi.mock("@/lib/community", () => ({ useUserId: () => "trainer" }));
vi.mock("./DiscoveryFilters", () => ({ DiscoveryFilters: () => null }));
vi.mock("@/integrations/supabase/client", () => ({
  supabase: {
    from: () => {
      let update: unknown;
      const builder = {
        update: (value: unknown) => {
          update = value;
          return builder;
        },
        select: () => builder,
        eq: (column: string, value: unknown) => {
          api.filters.push([column, value]);
          return builder;
        },
        contains: () => builder,
        containedBy: () => builder,
        abortSignal: () => builder,
        single: () => api.read(),
        maybeSingle: () => api.write(update),
      };
      return builder;
    },
  },
}));

const original = {
  discovery_tags: ["low_impact"],
  intensity: "gentle",
  modification_notes: "Use a wall for balance.",
  review_status: "approved",
  registration_required:false,
};

beforeEach(() => {
  api.read.mockReset().mockResolvedValue({ data: original, error: null });
  api.write.mockReset();
  api.filters.length = 0;
});

function openEditor(onSaved?:()=>void) {
  render(
    <QueryClientProvider client={new QueryClient()}>
      <WorkoutFocusEditor id="video" {...(onSaved?{onSaved}:{})} />
    </QueryClientProvider>,
  );
  const details = screen
    .getByText("Edit workout focus and modifications")
    .closest("details")!;
  details.open = true;
  fireEvent(details, new Event("toggle"));
}

it("only saves a loaded changed draft using the trainer and previous notes as write predicates", async () => {
  api.write.mockImplementation(async (update: typeof original) => ({
    data: { ...update, review_status: "pending" },
    error: null,
  }));
  const onSaved=vi.fn();
  openEditor(onSaved);
  expect(
    screen.queryByRole("button", { name: "Save workout labels" }),
  ).not.toBeInTheDocument();
  const save = await screen.findByRole("button", {
    name: "Save workout labels",
  });
  expect(save).toBeDisabled();
  fireEvent.change(
    screen.getByLabelText("Modifications and experience guidance"),
    {
      target: { value: "  Chair variation available.  " },
    },
  );
  fireEvent.click(save);
  await screen.findByText("Workout updates saved and pending review.");
  expect(api.write).toHaveBeenCalledWith({
    discovery_tags: ["low_impact"],
    intensity: "gentle",
    modification_notes: "Chair variation available.",
    registration_required:false,
  });
  expect(api.filters).toContainEqual(["user_id", "trainer"]);
  expect(api.filters).toContainEqual([
    "modification_notes",
    original.modification_notes,
  ]);
  expect(save).toBeDisabled();
  expect(onSaved).toHaveBeenCalledOnce();
});

it("requires a reload when the reviewed workout changed before saving", async () => {
  api.write.mockResolvedValue({ data: null, error: null });
  openEditor();
  const notes = await screen.findByLabelText(
    "Modifications and experience guidance",
  );
  fireEvent.change(notes, { target: { value: "My stale edit" } });
  fireEvent.click(screen.getByRole("button", { name: "Save workout labels" }));
  const reload = await screen.findByRole("button", {
    name: "Reload workout details",
  });
  expect(
    screen.getByRole("button", { name: "Save workout labels" }),
  ).toBeDisabled();
  api.read.mockResolvedValue({
    data: { ...original, modification_notes: "Newer edit" },
    error: null,
  });
  fireEvent.click(reload);
  await waitFor(() => expect(notes).toHaveValue("Newer edit"));
  expect(api.write).toHaveBeenCalledTimes(1);
});


it("saves a free registration requirement using the prior setting as an ownership and conflict predicate",async()=>{
  api.write.mockImplementation(async update=>({data:{...update,review_status:"pending"},error:null}));
  openEditor();
  fireEvent.click(await screen.findByLabelText("Require a free Tryumph account to play this workout when publicly released"));
  fireEvent.click(screen.getByRole("button",{name:"Save workout labels"}));
  await screen.findByText("Workout updates saved and pending review.");
  expect(api.write).toHaveBeenCalledWith(expect.objectContaining({registration_required:true}));
  expect(api.filters).toContainEqual(["registration_required",false]);
});
