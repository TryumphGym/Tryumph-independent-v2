// @vitest-environment jsdom
import {cleanup,fireEvent,render,screen,within} from "@testing-library/react";
import {afterEach,expect,it} from "vitest";
import {FounderReconciledStreams,reconcileStreams} from "./FounderReconciledStreams";
afterEach(cleanup);
type Inputs=Parameters<typeof reconcileStreams>[0];
const fixture=()=>Object.fromEntries(["live","private","programs","memberships","ads","spotlight","other"].map(key=>[key,{gross:"0",revenue:"0",obligations:"0",expense:"0"}])) as Inputs;
it("requires explicit complete reconciled inputs and does not treat blank or invalid amounts as zero",()=>{
 const rows=fixture();
 expect(reconcileStreams(rows,false)).toBeNull();
 expect(reconcileStreams(rows,true)?.totals).toEqual({gross:0,revenue:0,obligations:0,expense:0,contribution:0});
 rows.programs.revenue="";
 expect(reconcileStreams(rows,true)).toBeNull();
 rows.programs.revenue="2.005";
 expect(reconcileStreams(rows,true)).toBeNull();
 rows.programs.revenue="2";
 rows.programs.obligations="-1";
 expect(reconcileStreams(rows,true)).toBeNull();
});
it("separates gross marketplace volume, recognized revenue, unpaid obligations and stream contribution",()=>{
 const rows=fixture();
 rows.live={gross:"500.00",revenue:"200.00",obligations:"100.00",expense:"50.00"};
 rows.programs={gross:"1000.00",revenue:"100.00",obligations:"250.00",expense:"120.00"};
 rows.ads={gross:"99999",revenue:"30.00",obligations:"10.00",expense:"5.00"};
 rows.other.revenue="-20";
 const report=reconcileStreams(rows,true);
 expect(report?.totals).toEqual({gross:150000,revenue:31000,obligations:36000,expense:17500,contribution:13500});
 expect(report?.rows.find(row=>row.key==="programs")?.contribution).toBe(-2000);
});
it("shows only a confirmed report and invalidates confirmation after editing",()=>{
 render(<FounderReconciledStreams/>);
 const details=screen.getByText("Reconciled financial report by revenue stream").closest("details")!;
 details.open=true;fireEvent(details,new Event("toggle"));
 const panel=within(screen.getByRole("region",{name:"Manual reconciled financial report"}));
 expect(panel.getByRole("status")).toHaveTextContent("Unavailable");
 fireEvent.change(panel.getByLabelText("Reporting start (UTC)"),{target:{value:"2020-01-01"}});
 fireEvent.change(panel.getByLabelText("Reporting end (UTC, inclusive)"),{target:{value:"2020-01-31"}});
 for(const input of panel.getAllByRole("textbox"))fireEvent.change(input,{target:{value:"0"}});
 fireEvent.click(panel.getByRole("checkbox"));
 expect(panel.getByText("Gross marketplace transaction volume")).toBeInTheDocument();
 expect(panel.getByRole("button",{name:"Export reconciled report (JSON)"})).toBeEnabled();
 fireEvent.change(panel.getAllByRole("textbox")[0]!,{target:{value:"10"}});
 expect(panel.getByRole("checkbox")).not.toBeChecked();
 expect(panel.getByRole("status")).toHaveTextContent("Unavailable");
 expect(panel.queryByRole("button",{name:"Export reconciled report (JSON)"})).toBeNull();
});
