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
  Link: ({ children, to, hash, search }: { children: ReactNode; to: string; hash?: string; search?: Record<string,string> }) => (
    <a href={to + (search ? "?" + new URLSearchParams(search).toString() : "") + (hash ? "#" + hash : "")}>{children}</a>
  ),
}));
import { MemberFitnessCalendar } from "./MemberFitnessCalendar";
import { MemberWorkoutInvitations } from "./MemberWorkoutInvitations";
import { asLocalCalendarInput, weeklyCalendarDates } from "@/lib/member-calendar";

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
      if (method === "list_member_program_calendar" || method === "my_live_privacy_overrides" || method === "list_member_calendar_reminders") return {abortSignal:async()=>({data:[],error:null})};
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
    if (method === "member_workout_invitation_inbox") {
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
    if (method === "member_workout_invitation_respond") state = "accepted";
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
    "member_workout_invitation_respond",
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
  expect(fixtures.rpc).toHaveBeenCalledWith("member_workout_invitation_inbox",{p_owner:"member"});
  expect(fixtures.rpc.mock.calls.filter(([name])=>name==="member_workout_invitation_respond")).toHaveLength(1);
  expect(fixtures.rpc).toHaveBeenCalledWith(
    "member_workout_invitation_respond",
    {
      p_owner: "member",
      p_invite: "invitation",
      p_accept: true,
      p_starts_at: date.toISOString(),
    },
  );
  expect(
    await screen.findByText("From Partner · accepted"),
  ).toBeInTheDocument();
});

it("adds bounded weekly occurrences atomically and retries with the same occurrence IDs", async () => {
  let attempts = 0;
  fixtures.rpc.mockImplementation((method: string) => {
    if (method === "save_member_calendar_series") {
      attempts++;
      return Promise.resolve({ error: attempts === 1 ? new Error("response lost") : null });
    }
    return { abortSignal: async () => ({ data: [], error: null }) };
  });
  render(
    <QueryClientProvider client={new QueryClient()}>
      <MemberFitnessCalendar userId="member" />
    </QueryClientProvider>,
  );
  const localStart = "2027-02-03T13:20";
  fireEvent.change(screen.getByLabelText("Activity"), {
    target: { value: "Weekly walk" },
  });
  fireEvent.change(screen.getByLabelText("Local date and time"), {
    target: { value: localStart },
  });
  fireEvent.change(screen.getByLabelText("Repeat weekly"), {
    target: { value: "3" },
  });
  const submit = screen.getByRole("button", { name: "Add private plans" });
  fireEvent.click(submit);
  await waitFor(() => expect(submit).not.toBeDisabled());
  fireEvent.click(submit);
  await screen.findByRole("button", { name: /^Add private plan$/ });
  const calls = fixtures.rpc.mock.calls.filter(([name]) => name === "save_member_calendar_series");
  expect(calls).toHaveLength(2);
  expect(calls[0]).toEqual(calls[1]);
  const firstArgs = calls[0]?.[1];
  expect(firstArgs).toMatchObject({
    p_title: "Weekly walk",
    p_starts: ["2027-02-03T13:20", "2027-02-10T13:20", "2027-02-17T13:20"].map(
      (local) => new Date(local).toISOString(),
    ),
  });
  expect(new Set(firstArgs?.p_ids).size).toBe(3);
  expect(fixtures.rpc).not.toHaveBeenCalledWith("share_member_calendar_plan", expect.anything());
});


it("preserves the selected wall-clock time across a daylight-saving boundary", () => {
  const dates = weeklyCalendarDates("2027-03-07T13:20", 3);
  expect(dates?.map((date) => asLocalCalendarInput(date.toISOString()))).toEqual([
    "2027-03-07T13:20",
    "2027-03-14T13:20",
    "2027-03-21T13:20",
  ]);
  expect(weeklyCalendarDates("2027-03-07T13:20", 13)).toBeNull();
});


it("offers an explicit per-reservation privacy override without changing attendance or booking",async()=>{
  const id="live-fixture";let privateRows:{session_id:string}[]=[];
  fixtures.rpc.mockImplementation((name:string,args?:Record<string,unknown>)=>{
    if(name==="list_member_calendar")return {abortSignal:async()=>({data:[{id,kind:"live",title:"Future class",starts_at:new Date(Date.now()+600000).toISOString(),status:"scheduled",owner_name:null,shared_with:[]}],error:null})};
    if(name==="my_live_privacy_overrides")return {abortSignal:async()=>({data:privateRows,error:null})};
    if(name==="set_my_live_reservation_private"){privateRows=args?.["p_private"]?[{session_id:id}]:[];return Promise.resolve({error:null});}
    return {abortSignal:async()=>({data:[],error:null})};
  });
  render(<QueryClientProvider client={new QueryClient()}><MemberFitnessCalendar userId="member"/></QueryClientProvider>);
  const control=await screen.findByLabelText("Keep this reservation private");
  expect(control).not.toBeChecked();fireEvent.click(control);
  await waitFor(()=>expect(control).toBeChecked());
  expect(fixtures.rpc).toHaveBeenCalledWith("set_my_live_reservation_private",{p_owner:"member",p_session:id,p_private:true});
  fireEvent.click(control);await waitFor(()=>expect(control).not.toBeChecked());
  expect(fixtures.rpc).toHaveBeenCalledWith("set_my_live_reservation_private",{p_owner:"member",p_session:id,p_private:false});
});


it("sets and cancels a private per-plan reminder without sharing or booking",async()=>{
  let rows:{plan_id:string;lead_minutes:number}[]=[];
  fixtures.rpc.mockImplementation((method:string,args?:Record<string,unknown>)=>{
    if(method==="list_member_calendar")return {abortSignal:async()=>({data:[{id:"plan-fixture",kind:"plan",title:"Future private walk",starts_at:new Date(Date.now()+3600000).toISOString(),status:"scheduled",owner_name:null,shared_with:[]}],error:null})};
    if(method==="list_member_calendar_reminders")return {abortSignal:async()=>({data:rows,error:null})};
    if(method==="set_member_calendar_reminder"){rows=args?.["p_minutes"]?[{plan_id:"plan-fixture",lead_minutes:Number(args["p_minutes"])}]:[];return Promise.resolve({error:null});}
    return {abortSignal:async()=>({data:[],error:null})};
  });
  render(<QueryClientProvider client={new QueryClient()}><MemberFitnessCalendar userId="member"/></QueryClientProvider>);
  const select=await screen.findByLabelText("Private inbox reminder");
  expect(select).toHaveValue("0");fireEvent.change(select,{target:{value:"30"}});
  await waitFor(()=>expect(select).toHaveValue("30"));
  expect(fixtures.rpc).toHaveBeenCalledWith("set_member_calendar_reminder",{p_owner:"member",p_plan:"plan-fixture",p_minutes:30});
  await waitFor(()=>expect(select).not.toBeDisabled());fireEvent.change(select,{target:{value:"0"}});
  await waitFor(()=>expect(select).toHaveValue("0"));
  expect(fixtures.rpc).not.toHaveBeenCalledWith("share_member_calendar_plan",expect.anything());
});


it("links to the exact authorized upcoming live class without triggering any reservation action",async()=>{
  const upcoming=new Date(Date.now()+600000).toISOString();
  const past=new Date(Date.now()-600000).toISOString();
  fixtures.activities=[
    {id:"partner-class",kind:"partner_live",title:"Partner class",starts_at:upcoming,status:"scheduled",owner_name:"Partner",shared_with:[]},
    {id:"own-class",kind:"live",title:"Own class",starts_at:upcoming,status:"scheduled",owner_name:null,shared_with:[]},
    {id:"cancelled-class",kind:"partner_live",title:"Cancelled class",starts_at:upcoming,status:"cancelled",owner_name:"Partner",shared_with:[]},
    {id:"past-class",kind:"partner_live",title:"Past class",starts_at:past,status:"scheduled",owner_name:"Partner",shared_with:[]},
  ];
  fixtures.rpc.mockImplementation((method:string)=>({abortSignal:async()=>({data:method==="list_member_calendar"?fixtures.activities:[],error:null})}));
  render(<QueryClientProvider client={new QueryClient()}><MemberFitnessCalendar userId="member"/></QueryClientProvider>);
  expect(await screen.findByRole("link",{name:"View this live class"})).toHaveAttribute("href","/live?classId=partner-class");
  expect(screen.getByRole("link",{name:"View your reserved class"})).toHaveAttribute("href","/live?classId=own-class");
  expect(fixtures.rpc.mock.calls.every(([method])=>["list_member_calendar","member_calendar_partners","list_member_program_calendar","list_member_calendar_reminders","my_live_privacy_overrides"].includes(method))).toBe(true);
});
