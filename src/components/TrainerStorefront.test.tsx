import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import {
  fireEvent,
  render,
  screen,
  waitFor,
  within,
} from "@testing-library/react";
import { expect, it, vi } from "vitest";
import { TrainerStorefront, WorkoutEquipmentStore, WorkoutEquipmentSummary, matchesStoreEquipment } from "./TrainerStorefront";

vi.mock("./ReportContent",()=>({ReportContent:({targetId,trainerStoreListing,label}:{targetId:string;trainerStoreListing:{id:string;title:string};label:string})=><button data-trainer={targetId} data-listing={trainerStoreListing.id}>{label}</button>}));

const api = vi.hoisted(() => ({
  fetch: vi.fn(),
  getSession: vi.fn(),
  rpc: vi.fn(),
}));
vi.mock("@/integrations/supabase/client", () => ({
  supabase: {
    auth: { getSession: api.getSession },
    rpc: api.rpc,
    from: () => {
      let trainerId = "";
      const builder = {
        select: () => builder,
        eq: (column: string, value: string) => {
          if (column === "trainer_id") trainerId = value;
          return builder;
        },
        order: () => builder,
        abortSignal: (signal: AbortSignal) => api.fetch(trainerId, signal),
      };
      return builder;
    },
  },
}));
it("shows affiliate commission disclosure next to eligible outbound links and isolates trainer listings", async () => {
  const items = [
    {
      id: "affiliate",
      title: "Resistance band",
      item_type: "affiliate",
      external_url: "https://seller.example/affiliate",
    },
    {
      id: "product",
      title: "Trainer’s guide",
      item_type: "product",
      external_url: "https://seller.example/guide",
    },
    {
      id: "unsafe",
      title: "Invalid destination",
      item_type: "affiliate",
      external_url: "javascript:alert(1)",
    },
  ].map((item) => ({
    ...item,
    description: "",
    image_url: null,
    price_cents: 0,
  }));
  api.fetch.mockImplementation(async (id: string) => ({
    data: id === "first" ? items : [],
    error: null,
  }));
  const client = new QueryClient();
  const view = (trainerId: string) => (
    <QueryClientProvider client={client}>
      <TrainerStorefront trainerId={trainerId} />
    </QueryClientProvider>
  );
  const result = render(view("first"));
  const affiliate = await screen.findByRole("link", {
    name: /Resistance band/,
  });
  expect(
    within(affiliate).getByText(/The trainer may earn a commission/),
  ).toBeInTheDocument();
  expect(affiliate).toHaveAttribute("href", "https://seller.example/affiliate");
  expect(affiliate).toHaveAttribute("rel", "noopener noreferrer sponsored");
  const product = screen.getByRole("link", { name: /Trainer’s guide/ });
  expect(
    within(product).queryByText(/may earn a commission/),
  ).not.toBeInTheDocument();
  expect(screen.queryByText("Invalid destination")).not.toBeInTheDocument();
  api.getSession.mockResolvedValueOnce({ data: { session: null } });
  expect(fireEvent.click(affiliate)).toBe(true);
  await waitFor(() => expect(api.getSession).toHaveBeenCalledOnce());
  expect(api.rpc).not.toHaveBeenCalled();

  api.getSession.mockResolvedValue({
    data: { session: { user: { id: "visitor" } } },
  });
  api.rpc.mockRejectedValueOnce(new Error("Analytics unavailable"));
  expect(fireEvent.click(affiliate)).toBe(true);
  await waitFor(() =>
    expect(api.rpc).toHaveBeenCalledWith("record_trainer_store_click", {
      p_item: "affiliate",
    }),
  );
  fireEvent(product, new MouseEvent("auxclick", { bubbles: true, button: 1 }));
  await waitFor(() =>
    expect(api.rpc).toHaveBeenCalledWith("record_trainer_store_click", {
      p_item: "product",
    }),
  );
  expect(api.rpc).toHaveBeenCalledTimes(2);
  result.rerender(view("second"));
  expect(screen.queryByText("Resistance band")).not.toBeInTheDocument();
});


it("distinguishes a failed storefront request from an empty store and retries", async () => {
  api.fetch.mockReset();
  api.fetch.mockResolvedValueOnce({data:null,error:new Error("offline")});
  api.fetch.mockResolvedValueOnce({data:[{
    id:"recovered", title:"Recovered listing", description:"", price_cents:0,
    item_type:"product", external_url:"https://seller.example/recovered", image_url:null,
  }],error:null});
  const client = new QueryClient();
  render(<QueryClientProvider client={client}><TrainerStorefront trainerId="retry-owner" /></QueryClientProvider>);
  expect(await screen.findByRole("alert")).toHaveTextContent("Trainer store unavailable");
  fireEvent.click(screen.getByRole("button",{name:"Retry store"}));
  expect(await screen.findByRole("link",{name:/Recovered listing/})).toBeInTheDocument();
  expect(screen.queryByRole("alert")).not.toBeInTheDocument();
});


it("matches only equipment title words and never treats a general storefront as a product match",()=>{
  expect(matchesStoreEquipment("Adjustable DUMBBELLS set","Dumbbells")).toBe(true);
  expect(matchesStoreEquipment("Doorway pull-up bar","Pull-up bar")).toBe(true);
  expect(matchesStoreEquipment("Mathematics workbook","Mat")).toBe(false);
  expect(matchesStoreEquipment("Generic product","No equipment")).toBe(false);
});

it("loads optional workout shopping only after opening it, distinguishes required gear, and limits results to published trainer listings",async()=>{
  api.fetch.mockReset();
  api.getSession.mockClear();
  api.rpc.mockClear();
  api.fetch.mockResolvedValue({data:[
    {id:"band",title:"Resistance band set",item_type:"affiliate",external_url:"https://seller.example/band",description:"",image_url:null,price_cents:1200},
    {id:"mat",title:"Yoga mat",item_type:"product",external_url:"https://seller.example/mat",description:"",image_url:null,price_cents:500},
    {id:"store",title:"Resistance bands shop",item_type:"external_store",external_url:"https://seller.example/store",description:"",image_url:null,price_cents:0},
    {id:"unsafe",title:"Resistance bands",item_type:"affiliate",external_url:"javascript:alert(1)",description:"",image_url:null,price_cents:0},
  ],error:null});
  const client=new QueryClient();
  const view=render(<QueryClientProvider client={client}><WorkoutEquipmentStore trainerId="equipment-owner" required={["Resistance bands","No equipment"]} optional={["Mat","Resistance bands","unrecognized"]}/></QueryClientProvider>);
  try{
    expect(api.fetch).not.toHaveBeenCalled();
    expect(screen.getByText("Required equipment: Resistance bands")).toBeInTheDocument();
    expect(screen.getByText("Optional equipment: Mat")).toBeInTheDocument();
    const disclosure=screen.getByText("Equipment & trainer store").closest("details")!;
    disclosure.open=true;
    fireEvent(disclosure,new Event("toggle"));
    const listing=await screen.findByRole("link",{name:/Resistance band set/});
    expect(within(listing).getByText(/may earn a commission/)).toBeInTheDocument();
    expect(screen.queryByRole("link",{name:/Yoga mat/})).not.toBeInTheDocument();
    expect(screen.queryByRole("link",{name:/Resistance bands shop/})).not.toBeInTheDocument();
    const select=screen.getByLabelText("Find equipment in this trainer’s store");
    fireEvent.change(select,{target:{value:"Mat"}});
    expect(screen.getByRole("link",{name:/Yoga mat/})).toBeInTheDocument();
    expect(screen.queryByRole("link",{name:/Resistance band set/})).not.toBeInTheDocument();
    fireEvent.change(select,{target:{value:""}});
    expect(screen.getByRole("link",{name:/Resistance bands shop/})).toBeInTheDocument();
    expect(screen.queryByRole("link",{name:/Resistance bands Visit seller/})).not.toBeInTheDocument();
    expect(api.fetch).toHaveBeenCalledWith("equipment-owner",expect.anything());
    expect(api.rpc).not.toHaveBeenCalled();
    expect(api.getSession).not.toHaveBeenCalled();
  }finally{view.unmount();client.clear();}
});
it("omits shopping when no supported workout equipment is specified",()=>{
  api.fetch.mockClear();
  const result=render(<WorkoutEquipmentStore trainerId="owner" required={["No equipment"]} optional={[]}/>);
  expect(result.container).toBeEmptyDOMElement();
  expect(api.fetch).not.toHaveBeenCalled();
  result.unmount();
});

it("provides a separate safety report action for each valid store listing without opening the merchant",async()=>{
 api.fetch.mockReset();
 api.fetch.mockResolvedValue({data:[
  {id:"reportable",title:"Resistance bands",description:"",price_cents:1000,item_type:"product",image_url:null,external_url:"https://seller.example/bands"},
  {id:"unsafe",title:"Unsafe URL",description:"",price_cents:0,item_type:"product",image_url:null,external_url:"javascript:alert(1)"},
 ],error:null});
 const client=new QueryClient();
 const view=render(<QueryClientProvider client={client}><TrainerStorefront trainerId="report-owner"/></QueryClientProvider>);
 try{
  const report=await screen.findByRole("button",{name:"Report store listing"});
  expect(report).toHaveAttribute("data-trainer","report-owner");
  expect(report).toHaveAttribute("data-listing","reportable");
  expect(report.closest("a")).toBeNull();
  expect(screen.getAllByRole("button",{name:"Report store listing"})).toHaveLength(1);
 }finally{view.unmount();client.clear();}
});

it("shows trainer-selected required and recommended gear before playback without accessing the store",()=>{
 api.fetch.mockClear();
 const view=render(<WorkoutEquipmentSummary required={["Mat","Mat"]} optional={["Mat","Resistance bands"]}/>);
 expect(screen.getByText("Required equipment: Mat")).toBeInTheDocument();
 expect(screen.getByText("Trainer-recommended optional equipment: Resistance bands")).toBeInTheDocument();
 expect(api.fetch).not.toHaveBeenCalled();
 view.rerender(<WorkoutEquipmentSummary required={["No equipment"]} optional={[]}/>);
 expect(screen.getByText("Required equipment: No equipment")).toBeInTheDocument();
 expect(screen.queryByText(/Trainer-recommended optional equipment/)).toBeNull();
 view.unmount();
});
