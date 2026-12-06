// @vitest-environment jsdom
import {
  act,
  cleanup,
  fireEvent,
  render,
  screen,
} from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";
import { NotificationPreferences } from "./NotificationPreferences";

const db = vi.hoisted(() => ({
  load: vi.fn(),
  upsert: vi.fn(),
}));
vi.mock("@/integrations/supabase/client", () => ({
  supabase: {
    from: () => ({
      select: () => ({
        eq: () => ({ maybeSingle: db.load }),
      }),
      upsert: db.upsert,
    }),
  },
}));
afterEach(() => {
  cleanup();
  vi.resetAllMocks();
});

it("waits for stored preferences and writes only the selected setting", async () => {
  let finish!: (data: unknown) => void;
  db.load.mockReturnValue(
    new Promise((resolve) => {
      finish = resolve;
    }),
  );
  db.upsert.mockResolvedValue({ error: null });
  render(<NotificationPreferences userId="member-a" />);
  expect(screen.queryByRole("checkbox")).toBeNull();

  await act(async () =>
    finish({ data: { poll_updates: true, session_updates: false } }),
  );
  const polls = screen.getByRole("checkbox", {
    name: "New polls in my Trybes",
  });
  expect((polls as HTMLInputElement).checked).toBe(true);
  fireEvent.click(polls);
  await screen.findByText("Notification preferences saved.");

  expect(db.upsert).toHaveBeenCalledWith(
    { user_id: "member-a", poll_updates: false },
    { defaultToNull: false },
  );
  expect(
    (
      screen.getByRole("checkbox", {
        name: "Session reminders and booking updates",
      }) as HTMLInputElement
    ).checked,
  ).toBe(false);
});
