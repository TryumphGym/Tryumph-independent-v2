import {
  cleanup,
  fireEvent,
  render,
  screen,
  waitFor,
} from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { afterEach, expect, it, vi } from "vitest";
import { AudienceDemandInsights, CreatorAnalytics } from "./CreatorBusiness";

const mock = vi.hoisted(() => ({ account: "trainer-a", rpc: vi.fn(), search: vi.fn() }));
vi.mock("@/lib/community", () => ({ useUserId: () => mock.account }));
vi.mock("@/integrations/supabase/client", () => ({
  supabase: {
    rpc: (name: string, ...args: unknown[]) =>
      name === "creator_public_workout_search_starts" ? mock.search(...args) : mock.rpc(name, ...args),
  },
}));

afterEach(() => {
  cleanup();
  mock.rpc.mockReset();
  mock.search.mockReset();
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
