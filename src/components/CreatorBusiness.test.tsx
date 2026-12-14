import {
  cleanup,
  fireEvent,
  render,
  screen,
  waitFor,
} from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { afterEach, expect, it, vi } from "vitest";
import { AudienceDemandInsights, CreatorAnalytics, CreatorProgramAnalytics, PartnershipInbox, WorkWithMe } from "./CreatorBusiness";

const mock = vi.hoisted(() => ({ account: "trainer-a", rpc: vi.fn(), search: vi.fn(), inbox: vi.fn(), getUser: vi.fn(), range: vi.fn() }));
vi.mock("@/lib/community", () => ({ useUserId: () => mock.account }));
vi.mock("@/integrations/supabase/client", () => ({
  supabase: {
    auth: {getUser: mock.getUser},
    from: () => {
      const chain = { select: () => chain, eq: () => chain, order: () => chain, range: (...args:unknown[]) => {mock.range(...args);return chain;}, abortSignal: () => mock.inbox() };
      return chain;
    },
    rpc: (name: string, ...args: unknown[]) =>
      name === "creator_public_workout_search_starts" ? mock.search(...args) : mock.rpc(name, ...args),
  },
}));

afterEach(() => {
  cleanup();
  mock.rpc.mockReset();
  mock.search.mockReset();
  mock.inbox.mockReset();
  mock.getUser.mockReset();
  mock.range.mockReset();
  mock.account = "trainer-a";
});

function renderDemand() {
  mock.search.mockImplementation(() => ({
    abortSignal: async () => ({ data: null, error: null }),
  }));
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  const tree = () => (
    <QueryClientProvider client={client}><AudienceDemandInsights /></QueryClientProvider>
  );
  const view = render(tree());
  return { rerender: () => view.rerender(tree()) };
}

it("retries demand reporting and drops the previous trainer's report on account switch", async () => {
  const report = {
    data: {
      sufficient: true,
      rows: [
        {
          source:"workouts",topic: { term: "Synthetic trainer demand", tags: [], equipment: [],minutes:0,difficulty:"" },
          members: 20,zeroResults:20,lowResults:20,averageSupply:0,repeatUnmetMembers:10,
        },
      ],
    },
    error: null,
  };
  mock.rpc
    .mockResolvedValueOnce({ error: { message: "Report unavailable" } })
    .mockResolvedValueOnce(report)
    .mockReturnValueOnce(new Promise(() => {}));
  const view = renderDemand();
  expect(await screen.findByRole("alert")).toHaveTextContent(
    "Report unavailable",
  );
  fireEvent.click(screen.getByRole("button", { name: "Retry report" }));
  expect(
    await screen.findByText("Synthetic trainer demand"),
  ).toBeInTheDocument();

  mock.account = "trainer-b";
  view.rerender();
  expect(
    screen.queryByText("Synthetic trainer demand"),
  ).not.toBeInTheDocument();
  expect(screen.getByText("Loading privacy-protected insights…")).toBeInTheDocument();
});

it("includes the entire local through date in the report's exclusive endpoint", async () => {
  mock.rpc.mockResolvedValue({ error: { message: "Synthetic test response" } });
  render(<CreatorAnalytics />);
  fireEvent.change(screen.getByLabelText("Reporting period"), {
    target: { value: "custom" },
  });
  fireEvent.change(screen.getByLabelText("From"), {
    target: { value: "2026-12-06" },
  });
  fireEvent.change(screen.getByLabelText("Through"), {
    target: { value: "2026-12-06" },
  });
  await waitFor(() =>
    expect(mock.rpc).toHaveBeenCalledWith("creator_business_report_for_account", {
      p_owner:"trainer-a",
      p_start: new Date(2026, 11, 6).toISOString(),
      p_end: new Date(2026, 11, 7).toISOString(),
    }),
  );
});

it("rejects malformed, suppressed or incomplete reports rather than showing false zeroes or stale data",async()=>{
 mock.rpc.mockResolvedValueOnce({data:{sufficient:false,rows:[{source:"workouts",topic:{term:"Must not display",tags:[],equipment:[],minutes:0,difficulty:""},members:20,zeroResults:20,lowResults:20,averageSupply:0}]},error:null}).mockResolvedValueOnce({data:{sufficient:false,rows:[]},error:null});
 renderDemand();
 expect(await screen.findByRole("alert")).toHaveTextContent("invalid or incomplete");
 expect(screen.queryByText("Must not display")).toBeNull();
 fireEvent.click(screen.getByRole("button",{name:"Retry report"}));
 await screen.findByText(/Insufficient data to show privacy-protected/);
});
it("fails closed if required business report fields are missing",async()=>{
 mock.rpc.mockResolvedValue({data:{followers:0,earnings:{}},error:null});
 render(<CreatorAnalytics/>);
 expect(await screen.findByRole("alert")).toHaveTextContent("invalid or incomplete");
 expect(screen.queryByText("Total earnings")).toBeNull();
});


const partnership=(id:string,trainer_id="trainer-a")=>({id,trainer_id,organization:"Organization "+id,collaboration:"Event",name:"Synthetic contact",email:"synthetic@example.invalid",description:"Test-only partnership",budget:"",timeline:"",status:"new",created_at:"2026-12-01T00:00:00Z"});
it("partnership inbox distinguishes loading, error, empty and paginated results",async()=>{
 mock.inbox.mockResolvedValueOnce({error:{message:"unavailable"}}).mockResolvedValueOnce({data:Array.from({length:26},(_,i)=>partnership(String(i))),error:null}).mockResolvedValueOnce({data:[partnership("25")],error:null});
 render(<PartnershipInbox/>);
 expect(screen.getByText("Loading professional inquiries…")).toBeInTheDocument();
 expect(await screen.findByRole("alert")).toHaveTextContent("Partnership inbox unavailable");
 fireEvent.click(screen.getByRole("button",{name:"Retry inquiries"}));
 await screen.findByText("Organization 0 · Event");
 expect(screen.queryByText("Organization 25 · Event")).toBeNull();
 fireEvent.click(screen.getByRole("button",{name:"Next inquiries"}));
 await screen.findByText("Organization 25 · Event");
 expect(mock.range).toHaveBeenLastCalledWith(25,50);
 expect(screen.queryByText("Organization 0 · Event")).toBeNull();
});
it("drops private partnership rows on account switch and rejects a mismatched owner response",async()=>{
 mock.inbox.mockResolvedValueOnce({data:[partnership("private")],error:null}).mockResolvedValueOnce({data:[partnership("private")],error:null});
 const view=render(<PartnershipInbox/>);
 await screen.findByText("Organization private · Event");
 mock.account="trainer-b";view.rerender(<PartnershipInbox/>);
 expect(screen.queryByText("Organization private · Event")).toBeNull();
 await screen.findByRole("alert");
 expect(screen.queryByText("Organization private · Event")).toBeNull();
});
it("discards professional inquiry drafts when the signed-in account changes",()=>{
 const view=render(<WorkWithMe trainerId="other-trainer"/>);
 fireEvent.click(screen.getByRole("button",{name:"Professional inquiry"}));
 fireEvent.change(screen.getByLabelText("Your name"),{target:{value:"Private draft"}});
 mock.account="trainer-b";view.rerender(<WorkWithMe trainerId="other-trainer"/>);
 expect(screen.queryByDisplayValue("Private draft")).toBeNull();
 fireEvent.click(screen.getByRole("button",{name:"Professional inquiry"}));
 expect(screen.getByLabelText("Your name")).toHaveValue("");
 expect(mock.rpc).not.toHaveBeenCalled();
});


it("shows program engagement only after validation and clears it when the trainer changes", async () => {
  const privateReport = {
    id: "11111111-1111-4111-8111-111111111111", title: "Trainer A plan",
    enrollments: 2, starts: 1, averageProgress: 30, completionRate: 0, lessons: [],
  };
  const read = vi.fn()
    .mockResolvedValueOnce({ data: null, error: null })
    .mockResolvedValueOnce({ data: [privateReport], error: null })
    .mockResolvedValueOnce({ data: [], error: null });
  mock.rpc.mockImplementation(() => ({ abortSignal: read }));
  const view = render(<CreatorProgramAnalytics />);
  expect(screen.getByRole("status")).toHaveTextContent("Loading program engagement");
  expect(screen.queryByText("No structured programs yet.")).toBeNull();
  expect(await screen.findByRole("alert")).toHaveTextContent("analytics unavailable");
  fireEvent.click(screen.getByRole("button", { name: "Retry program engagement" }));
  expect(await screen.findByText(/Trainer A plan/)).toBeInTheDocument();
  mock.account = "trainer-b";
  view.rerender(<CreatorProgramAnalytics />);
  expect(screen.queryByText(/Trainer A plan/)).toBeNull();
  expect(await screen.findByText("No structured programs yet.")).toBeInTheDocument();
  expect(read.mock.calls[1]?.[0].aborted).toBe(true);
});
