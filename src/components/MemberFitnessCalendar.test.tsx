import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import {
  cleanup,
  fireEvent,
  render,
  screen,
  waitFor,
} from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";
import type { ReactNode } from "react";

const fixtures = vi.hoisted(() => ({
  rpc: vi.fn(),
  activities: [] as Record<string, unknown>[],
}));
vi.mock("@/integrations/supabase/client", () => ({
  supabase: { rpc: fixtures.rpc },
}));
vi.mock("sonner", () => ({ toast: { error: vi.fn() } }));
vi.mock("@tanstack/react-router", () => ({
  Link: ({ children, to, hash }: { children: ReactNode; to: string; hash?: string }) => (
    <a href={hash ? `${to}#${hash}` : to}>{children}</a>
  ),
}));
import { MemberFitnessCalendar } from "./MemberFitnessCalendar";
import { MemberWorkoutInvitations } from "./MemberWorkoutInvitations";
import { asLocalCalendarInput } from "@/lib/member-calendar";

afterEach(() => {
  cleanup();
  fixtures.rpc.mockReset();
  fixtures.activities.length = 0;
});

it("uses a private planning RPC and requires an explicit separate share action", async () => {
  fixtures.rpc.mockImplementation(
    (method: string, args?: Record<string, unknown>) => {
      if (method === "list_member_calendar") {
        return {
          abortSignal: async () => ({ data: fixtures.activities, error: null }),
        };
      }
      if (method === "member_calendar_partners") {
        return {
          abortSignal: async () => ({
            data: [{ partner_id: "partner", partner_name: "Chosen Partner" }],
            error: null,
          }),
        };
      }
      if (method === "save_member_calendar_plan") {
        fixtures.activities = [
          {
            id: args?.["p_id"],
            title: args?.["p_title"],
            starts_at: args?.["p_starts_at"],
            kind: "plan",
            status: "scheduled",
            owner_name: null,
            shared_with: [],
          },
        ];
      }
      if (method === "share_member_calendar_plan") {
        fixtures.activities = fixtures.activities.map((activity) => ({
          ...activity,
          shared_with: args?.["p_enabled"] ? ["partner"] : [],
        }));
      }
      return Promise.resolve({ error: null });
    },
  );
  const client = new QueryClient();
  render(
    <QueryClientProvider client={client}>
      <MemberFitnessCalendar userId="member" />
    </QueryClientProvider>,
  );
  const time = new Date();
  // Use a day and afternoon hour valid in every local time zone.
  time.setDate(15);
  time.setHours(14, 30, 0, 0);
  const local = new Date(time.getTime() - time.getTimezoneOffset() * 60_000)
    .toISOString()
    .slice(0, 16);
  fireEvent.change(screen.getByLabelText("Activity"), {
    target: { value: "Plan a walk" },
  });
  fireEvent.change(screen.getByLabelText("Local date and time"), {
    target: { value: local },
  });
  fireEvent.click(screen.getByRole("button", { name: "Add private plan" }));
  expect(await screen.findByText("Plan a walk")).toBeInTheDocument();
  expect(screen.getByRole("link", { name: "Message your accountability partners" }))
    .toHaveAttribute("href", "/trybes#trybe-messages");
  expect(fixtures.rpc).toHaveBeenCalledWith("save_member_calendar_plan", {
    p_id: expect.any(String),
    p_title: "Plan a walk",
    p_starts_at: time.toISOString(),
  });
  expect(fixtures.rpc).not.toHaveBeenCalledWith(
    "share_member_calendar_plan",
    expect.anything(),
  );
  const share = await screen.findByRole("checkbox", { name: "Chosen Partner" });
  expect(share).not.toBeChecked();
  fireEvent.click(share);
  await waitFor(() => expect(share).toBeChecked());
  expect(fixtures.rpc).toHaveBeenCalledWith("share_member_calendar_plan", {
    p_plan: expect.any(String),
    p_partner: "partner",
    p_enabled: true,
  });
});

it("requires explicit acceptance before adding an invited workout at a private time", async () => {
  let state = "pending";
  fixtures.rpc.mockImplementation((method: string) => {
    if (method === "list_member_workout_invitations") {
      return {
        abortSignal: async () => ({
          data: [
            {
              id: "invitation",
              workout_id: "video",
              workout_title: "Invited workout",
              partner_name: "Partner",
              incoming: true,
              state,
            },
          ],
          error: null,
        }),
      };
    }
    if (method === "respond_member_workout_invitation") state = "accepted";
    return Promise.resolve({ error: null });
  });
  const onPlanned = vi.fn();
  render(
    <QueryClientProvider client={new QueryClient()}>
      <MemberWorkoutInvitations
        userId="member"
        partners={[]}
        onPlanned={onPlanned}
      />
    </QueryClientProvider>,
  );
  const choose = await screen.findByRole("button", {
    name: "Choose my workout time",
  });
  fireEvent.click(choose);
  expect(onPlanned).not.toHaveBeenCalled();
  expect(fixtures.rpc).not.toHaveBeenCalledWith(
    "respond_member_workout_invitation",
    expect.anything(),
  );
  const date = new Date();
  date.setDate(date.getDate() + 1);
  date.setHours(12, 30, 0, 0);
  fireEvent.change(screen.getByLabelText("My private workout time"), {
    target: { value: asLocalCalendarInput(date.toISOString()) },
  });
  fireEvent.click(
    screen.getByRole("button", { name: "Accept and add to calendar" }),
  );
  await waitFor(() => expect(onPlanned).toHaveBeenCalledWith(date));
  expect(fixtures.rpc).toHaveBeenCalledWith(
    "respond_member_workout_invitation",
    {
      p_invite: "invitation",
      p_accept: true,
      p_starts_at: date.toISOString(),
    },
  );
  expect(
    await screen.findByText("From Partner · accepted"),
  ).toBeInTheDocument();
});
