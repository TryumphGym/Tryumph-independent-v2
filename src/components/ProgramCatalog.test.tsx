// @vitest-environment jsdom
import { cleanup,fireEvent,render,screen,waitFor } from "@testing-library/react";
import { afterEach,expect,it,vi } from "vitest";
import { ProgramCatalog } from "./ProgramCatalog";
const f=vi.hoisted(()=>({userId:"member-a",fail:false,rpc:vi.fn(),demand:vi.fn(),from:vi.fn()}));
vi.mock("@tanstack/react-router",()=>({Link:({children}:{children:React.ReactNode})=><a>{children}</a>}));
vi.mock("@/lib/community",()=>({useUserId:()=>f.userId}));
vi.mock("@/lib/demand",()=>({trackDiscoveryDemand:f.demand}));
vi.mock("./TrainerDiscoveryFilter",()=>({TrainerDiscoveryFilter:()=>null}));
vi.mock("@/integrations/supabase/client",()=>({supabase:{rpc:f.rpc,from:f.from}}));
function setup(){
 f.rpc.mockImplementation(()=>({abortSignal:()=>Promise.resolve({data:f.fail?null:[],error:f.fail?new Error("Unavailable"):null})}));
 f.from.mockImplementation((table:string)=>{
   let account="";
   const q={
      select:()=>q,eq:(column:string,value:string)=>{if(column==="user_id")account=value;return q;},or:()=>q,order:()=>q,range:()=>q,in:()=>q,
     abortSignal:()=>table==="program_member_enrollments"
       ? account==="member-b" ? new Promise(()=>{}) : Promise.resolve({data:[{program_id:"private-program"}],error:null})
       : Promise.resolve({data:[{id:"private-program",title:"Member A private enrollment",description:"Private library listing",summary:{mode:"free",duration_weeks:1,difficulty:"Beginner",access_period:"lifetime"}}],error:null}),
   };
   return q;
 });
}
afterEach(()=>{cleanup();f.userId="member-a";f.fail=false;vi.resetAllMocks();});
it("keeps discovery separate from the private library and clears it on account change",async()=>{
 setup();
 const rendered=render(<ProgramCatalog/>);
 await screen.findByText(/No published programs match these filters yet/);
 expect(f.from).not.toHaveBeenCalled();
 fireEvent.click(screen.getByRole("button",{name:"My program library"}));
 await screen.findByRole("heading",{name:"Member A private enrollment"});
 f.userId="member-b";rendered.rerender(<ProgramCatalog/>);
 expect(screen.queryByRole("heading",{name:"Member A private enrollment"})).toBeNull();
 fireEvent.click(screen.getByRole("button",{name:"My program library"}));
 expect(screen.getByText("Loading your programs…")).toBeTruthy();
});
it("passes combined filters before pagination and clears all controls",async()=>{
 setup();f.fail=true;render(<ProgramCatalog/>);
 await screen.findByRole("alert");
 f.fail=false;fireEvent.click(screen.getByRole("button",{name:"Retry programs"}));
 await screen.findByText(/No published programs match these filters yet/);
 fireEvent.click(screen.getByText("More program filters"));
 fireEvent.change(screen.getByLabelText("Format"),{target:{value:"mixed"}});
 fireEvent.change(screen.getByLabelText("Access"),{target:{value:"paid"}});
 fireEvent.change(screen.getByLabelText("Maximum price (USD)"),{target:{value:"50"}});
 fireEvent.change(screen.getByLabelText("Difficulty"),{target:{value:"Beginner"}});
 fireEvent.change(screen.getByLabelText("Daily time commitment"),{target:{value:"20"}});
 fireEvent.change(screen.getByLabelText("Program duration"),{target:{value:"4"}});
 fireEvent.change(screen.getByLabelText("Equipment",{exact:true}),{target:{value:"Mat"}});
 await waitFor(()=>expect(f.rpc).toHaveBeenLastCalledWith("search_program_directory",expect.objectContaining({p_format:"mixed",p_access:"paid",p_max_price:5000,p_difficulty:"Beginner",p_max_daily_minutes:20,p_max_weeks:4,p_equipment:"Mat",p_page:0})));
 fireEvent.click(screen.getByRole("button",{name:"Clear program filters"}));
 await waitFor(()=>expect(f.rpc).toHaveBeenLastCalledWith("search_program_directory",expect.objectContaining({p_format:"all",p_access:"all",p_max_price:1000000,p_page:0,p_preferred_goal:""})));
});
it("personalization is opt-in and is not sent to analytics or private profile tables",async()=>{
 setup();render(<ProgramCatalog/>);
 await screen.findByText(/No published programs match these filters yet/);
 f.demand.mockClear();
 fireEvent.click(screen.getByText("Optional recommendations"));
 fireEvent.click(screen.getByLabelText("Rank programs by preferences I choose here"));
 fireEvent.change(screen.getByLabelText("Preferred fitness focus"),{target:{value:"strength"}});
 fireEvent.change(screen.getByLabelText("Preferred difficulty"),{target:{value:"Beginner"}});
 await waitFor(()=>expect(f.rpc).toHaveBeenLastCalledWith("search_program_directory",expect.objectContaining({p_preferred_goal:"strength",p_preferred_difficulty:"Beginner",p_sort:"relevance"})));
 expect(f.demand).not.toHaveBeenCalled();
 expect(f.from).not.toHaveBeenCalled();
 fireEvent.click(screen.getByLabelText("Rank programs by preferences I choose here"));
 await waitFor(()=>expect(f.rpc).toHaveBeenLastCalledWith("search_program_directory",expect.objectContaining({p_preferred_goal:"",p_preferred_difficulty:"all"})));
});

it("does not request or log the previous search while a new query is pending",async()=>{
 setup();
 render(<ProgramCatalog/>);
 await screen.findByText(/No published programs match these filters yet/);
 f.rpc.mockClear();
 f.demand.mockClear();
 fireEvent.change(screen.getByLabelText("Search programs"),{target:{value:"strength"}});
 fireEvent.click(screen.getByRole("button",{name:/^Free$/}));
 expect(screen.getByText("Loading programs…")).toHaveAttribute("role","status");
 expect(f.rpc).not.toHaveBeenCalled();
 expect(f.demand).not.toHaveBeenCalled();
 await waitFor(()=>expect(f.rpc).toHaveBeenLastCalledWith("search_program_directory",expect.objectContaining({p_query:"strength",p_access:"free",p_page:0})));
 await waitFor(()=>expect(f.demand).toHaveBeenCalledWith(expect.objectContaining({query:"strength"})));
});

it("opens a trainer-filtered public directory without locking the filter or hiding the private library",async()=>{
 setup();
 const trainer="11111111-1111-4111-8111-111111111111";
 render(<ProgramCatalog initialTrainer={trainer}/>);
 await screen.findByText(/No published programs match these filters yet/);
 expect(f.rpc).toHaveBeenLastCalledWith("search_program_directory",expect.objectContaining({p_trainer:trainer,p_page:0}));
 expect(screen.getByRole("button",{name:"My program library"})).toBeInTheDocument();
 fireEvent.click(screen.getByRole("button",{name:"Remove Selected trainer filter"}));
 await waitFor(()=>expect(f.rpc.mock.calls.at(-1)?.[1]).not.toHaveProperty("p_trainer"));
});

it("aborts the obsolete catalog request and ignores its late result",async()=>{
 setup();
 const pending:Array<{signal:AbortSignal;resolve:(value:{data:unknown[];error:null})=>void}>=[];
 f.rpc.mockImplementation(()=>({abortSignal:(signal:AbortSignal)=>new Promise(resolve=>pending.push({signal,resolve}))}));
 render(<ProgramCatalog/>);
 await waitFor(()=>expect(pending.length).toBe(1));
 fireEvent.click(screen.getByRole("button",{name:/^Free$/}));
 await waitFor(()=>expect(pending.length).toBe(2));
 expect(pending[0]!.signal.aborted).toBe(true);
 pending[0]!.resolve({data:[],error:null});
 expect(screen.getByText("Loading programs…")).toBeInTheDocument();
 pending[1]!.resolve({data:[],error:null});
 await screen.findByText(/No published programs match these filters yet/);
});


it("rejects partial search results and retries with the original filters without recording invalid demand", async () => {
  setup();
  const validRow = {
    id: "11111111-1111-4111-8111-111111111111", trainer_id: "22222222-2222-4222-8222-222222222222",
    trainer_name: "Fixture trainer", title: "Synthetic video program", description: "Fixture",
    cover_url: "", media_format: "video", duration_weeks: 2, difficulty: "Beginner",
    access_mode: "native", price_cents: 2000, access_period: "lifetime", daily_minutes: 20,
  };
  f.rpc
    .mockReturnValueOnce({ abortSignal: async () => ({ data: [validRow, { ...validRow, price_cents: null }], error: null }) })
    .mockReturnValueOnce({ abortSignal: async () => ({ data: [validRow], error: null }) });
  render(<ProgramCatalog />);
  expect(await screen.findByRole("alert")).toHaveTextContent("Programs are unavailable");
  expect(screen.queryByRole("heading", { name: validRow.title })).toBeNull();
  expect(f.demand).not.toHaveBeenCalled();
  fireEvent.click(screen.getByRole("button", { name: "Retry programs" }));
  expect(await screen.findByRole("heading", { name: validRow.title })).toBeInTheDocument();
  expect(screen.getByText("$20.00 · one-time purchase")).toBeInTheDocument();
  expect(f.rpc.mock.calls[0]).toEqual(f.rpc.mock.calls[1]);
});

it("requests active unexpired library access and fails closed on rows outside those enrollments", async () => {
  setup();
  const filters = vi.fn();
  let foreign = true;
  f.from.mockImplementation((table: string) => {
    const query = {
      select: () => query, eq: (...args: unknown[]) => {filters(...args); return query;},
      or: (...args: unknown[]) => {filters(...args); return query;},
      order: () => query, range: () => query, in: () => query,
      abortSignal: async () => ({error:null,data:table==="program_member_enrollments" ?
        [{program_id:"private-program"}] : [{
          id:foreign?"foreign-program":"private-program", title:"Private training plan", description:"Fixture",
          summary:{mode:"free",duration_weeks:1,difficulty:"Beginner",access_period:"lifetime"},
        }]}),
    };
    return query;
  });
  render(<ProgramCatalog />);
  fireEvent.click(screen.getByRole("button",{name:"My program library"}));
  expect(await screen.findByRole("alert")).toHaveTextContent("Your program library could not load");
  expect(screen.queryByText("Private training plan")).toBeNull();
  expect(filters).toHaveBeenCalledWith("user_id","member-a");
  expect(filters).toHaveBeenCalledWith("state","active");
  expect(filters).toHaveBeenCalledWith(expect.stringMatching(/^expires_at.is.null,expires_at.gt\./));
  foreign = false;
  fireEvent.click(screen.getByRole("button",{name:"Retry"}));
  expect(await screen.findByRole("heading",{name:"Private training plan"})).toBeInTheDocument();
});
