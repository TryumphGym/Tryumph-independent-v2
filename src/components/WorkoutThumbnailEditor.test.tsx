import { fireEvent, render, screen } from "@testing-library/react";
import { expect, it, vi } from "vitest";
import { WorkoutThumbnailEditor } from "./WorkoutThumbnailEditor";

const rpc = vi.hoisted(() => vi.fn());
vi.mock("./ProgramImagePreview", () => ({
  ProgramImagePreview: () => <p>Private reviewed image</p>,
}));
vi.mock("@/integrations/supabase/client", () => ({
  supabase: {
    rpc,
    from: (table: string) => {
      const query = {
        select: () => query,
        eq: () => query,
        order: () => query,
        abortSignal: () => query,
        maybeSingle: () => Promise.resolve({ data: null, error: null }),
        then: (resolve: (result: unknown) => void) =>
          resolve({
            error: null,
            data:
              table === "program_images"
                ? [{ id: "image", created_at: "2026-11-01T00:00:00Z" }]
                : null,
          }),
      };
      return query;
    },
  },
}));

it("applies and removes an approved image via the account-bound mutation", async () => {
  rpc.mockResolvedValue({ error: null });
  render(<WorkoutThumbnailEditor id="workout" owner="trainer" />);
  const select = await screen.findByRole("combobox", {
    name: "Thumbnail image",
  });
  fireEvent.change(select, { target: { value: "image" } });
  expect(screen.getByText("Private reviewed image")).toBeVisible();
  fireEvent.click(screen.getByRole("button", { name: "Save thumbnail" }));
  await screen.findByText("Workout thumbnail saved.");
  fireEvent.change(select, { target: { value: "" } });
  fireEvent.click(screen.getByRole("button", { name: "Save thumbnail" }));
  await screen.findByText("Workout thumbnail saved.");
  expect(rpc.mock.calls).toEqual([
    [
      "set_workout_thumbnail",
      { p_owner: "trainer", p_video: "workout", p_image: "image" },
    ],
    [
      "set_workout_thumbnail",
      { p_owner: "trainer", p_video: "workout", p_image: null },
    ],
  ]);
});
