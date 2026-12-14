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

it("keeps weekly opt-ins out of both quiet-hours writes", async () => {
  db.load.mockResolvedValue({
    data: {
      weekly_progress_summary: false,
      weekly_motivation: false,
      quiet_start: 1320,
      quiet_end: 420,
      quiet_timezone: "America/Chicago",
    },
  });
  db.upsert.mockResolvedValue({ error: null });
  render(<NotificationPreferences userId="member-a" />);
  fireEvent.click(
    await screen.findByRole("checkbox", {
      name: "Weekly workout summary in my inbox",
    }),
  );
  await screen.findByText("Notification preferences saved.");
  fireEvent.click(screen.getByRole("button", { name: "Save quiet hours" }));
  await screen.findByText("Notification preferences saved.");
  expect(db.upsert.mock.calls[1]?.[0]).toEqual({
    user_id: "member-a",
    quiet_start: 1320,
    quiet_end: 420,
    quiet_timezone: expect.any(String),
  });
  fireEvent.click(screen.getByRole("button", { name: "Turn off quiet hours" }));
  await screen.findByText("Notification preferences saved.");
  expect(db.upsert.mock.calls[2]?.[0]).toEqual({
    user_id: "member-a",
    quiet_start: null,
    quiet_end: null,
    quiet_timezone: null,
  });
});

it("defaults email to off and changes only the current member's email delivery preference", async () => {
  db.load.mockResolvedValue({ data: null, error: null });
  db.upsert.mockResolvedValue({ error: null });
  render(<NotificationPreferences userId="member-a" />);
  const email = await screen.findByRole("checkbox", { name: "Email me a reminder when selected updates are available" });
  expect(email).not.toBeChecked();
  fireEvent.click(email);
  await screen.findByText("Notification preferences saved.");
  expect(email).toBeChecked();
  expect(db.upsert).toHaveBeenCalledExactlyOnceWith({ user_id: "member-a", email_updates: true }, { defaultToNull: false });
});


it("clears the previous member's settings and does not permit edits until the new account loads",async()=>{
  db.upsert.mockResolvedValue({error:null});
  db.load.mockResolvedValueOnce({data:{weekly_partner_checkin:true}});
  let finish!:(value:unknown)=>void;
  db.load.mockImplementationOnce(()=>new Promise(resolve=>{finish=resolve;}));
  const ui=render(<NotificationPreferences userId="member-a"/>);
  expect((await screen.findByRole("checkbox",{name:"Weekly accountability partner check-in reminder in my inbox"}) as HTMLInputElement).checked).toBe(true);
  ui.rerender(<NotificationPreferences userId="member-b"/>);
  expect(screen.queryByRole("checkbox")).toBeNull();
  await act(async()=>finish({data:{weekly_partner_checkin:false}}));
  fireEvent.click(screen.getByRole("checkbox",{name:"Weekly accountability partner check-in reminder in my inbox"}));
  await screen.findByText("Notification preferences saved.");
  expect(db.upsert).toHaveBeenCalledWith({user_id:"member-b",weekly_partner_checkin:true},{defaultToNull:false});
});


it("keeps quiet-hour fields locked during a save and distinguishes unsaved edits",async()=>{
  db.load.mockResolvedValue({data:{quiet_start:1320,quiet_end:420,quiet_timezone:"America/Chicago"}});
  let finish!:(value:unknown)=>void;
  db.upsert.mockImplementation(()=>new Promise(resolve=>{finish=resolve;}));
  render(<NotificationPreferences userId="member-a"/>);
  const start=await screen.findByLabelText("Start");
  const end=screen.getByLabelText("End");
  fireEvent.change(start,{target:{value:"21:00"}});
  expect(screen.getByText("Quiet hours have unsaved changes.")).toBeInTheDocument();
  fireEvent.click(screen.getByRole("button",{name:"Save quiet hours"}));
  expect(start).toBeDisabled();
  expect(end).toBeDisabled();
  expect(db.upsert).toHaveBeenCalledWith({user_id:"member-a",quiet_start:1260,quiet_end:420,quiet_timezone:expect.any(String)},{defaultToNull:false});
  await act(async()=>finish({error:null}));
  expect(start).not.toBeDisabled();
  expect(screen.queryByText("Quiet hours have unsaved changes.")).not.toBeInTheDocument();
});
