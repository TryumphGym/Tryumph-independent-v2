// @vitest-environment jsdom
import {cleanup,fireEvent,render,screen,within} from "@testing-library/react";
import {afterEach,expect,it} from "vitest";
import {cohortEconomics,FounderCohortEconomics} from "./FounderCohortEconomics";
afterEach(cleanup);
it("requires explicit confirmation and valid nonnegative CAC spend and positive whole customer counts",()=>{
 const input={amount:"250.50",customers:"10",confirmed:true,kind:"cac" as const};
 expect(cohortEconomics(input)).toBe(2505);
 for(const overrides of [{confirmed:false},{amount:""},{amount:"-1"},{amount:"1.001"},{customers:"0"},{customers:"1.5"},{customers:""}])expect(cohortEconomics({...input,...overrides})).toBeNull();
 expect(cohortEconomics({...input,amount:"0"})).toBe(0);
});
it("requires a sufficient closed cohort and allows a negative retained result without presenting a forecast",()=>{
 const input={amount:"1000",customers:"20",confirmed:true,kind:"ltv" as const};
 expect(cohortEconomics(input)).toBe(5000);
 expect(cohortEconomics({...input,customers:"19"})).toBeNull();
 expect(cohortEconomics({...input,amount:"-100"})).toBe(-500);
});
it("does not produce a CAC result until dates, channel and reconciliation are entered and clears confirmation after edits",()=>{
 render(<FounderCohortEconomics/>);
 const panel=within(screen.getByRole("region",{name:"Customer acquisition cost"}));
 expect(panel.getByRole("status")).toHaveTextContent("Unavailable");
 fireEvent.change(panel.getByLabelText("Acquisition channel"),{target:{value:"Paid search"}});
 fireEvent.change(panel.getByLabelText("Period start (UTC)"),{target:{value:"2020-01-01"}});
 fireEvent.change(panel.getByLabelText("Period end (UTC, inclusive)"),{target:{value:"2020-01-31"}});
 fireEvent.change(panel.getByLabelText("Reconciled acquisition spend (USD)"),{target:{value:"100"}});
 fireEvent.change(panel.getByLabelText("Attributed new paying customers"),{target:{value:"5"}});
 expect(panel.getByRole("status")).toHaveTextContent("Unavailable");
 fireEvent.click(panel.getByRole("checkbox"));
 expect(panel.getByRole("status")).toHaveTextContent("$20.00 per paying customer");
 fireEvent.change(panel.getByLabelText("Attributed new paying customers"),{target:{value:"10"}});
 expect(panel.getByRole("checkbox")).not.toBeChecked();
 expect(panel.getByRole("status")).toHaveTextContent("Unavailable");
 fireEvent.click(panel.getByRole("checkbox"));
 expect(panel.getByRole("status")).toHaveTextContent("$10.00 per paying customer");
 fireEvent.click(panel.getByRole("button",{name:"Clear acquisition inputs"}));
 expect(panel.getByRole("status")).toHaveTextContent("Unavailable");
 expect(panel.getByLabelText("Reconciled acquisition spend (USD)")).toHaveValue("");
});

it("requires a documented completed-lifetime cohort, not merely an ended reporting period",()=>{
 render(<FounderCohortEconomics/>);
 const panel=within(screen.getByRole("region",{name:"Historical customer lifetime value"}));
 fireEvent.change(panel.getByLabelText("Cohort measurement start (UTC)"),{target:{value:"2020-01-01"}});
 fireEvent.change(panel.getByLabelText("Closed cohort end (UTC, inclusive)"),{target:{value:"2025-01-31"}});
 fireEvent.change(panel.getByLabelText("Reconciled retained platform revenue (USD)"),{target:{value:"1000"}});
 fireEvent.change(panel.getByLabelText("All paying customers in closed cohort"),{target:{value:"20"}});
 fireEvent.click(panel.getByRole("checkbox"));
 expect(panel.getByRole("status")).toHaveTextContent("Unavailable");
 fireEvent.change(panel.getByLabelText("Documented customer lifetime closure policy (no customer identifiers)"),{target:{value:"Verified full lifetime closure after final payment and adjustments."}});
 expect(panel.getByRole("checkbox")).not.toBeChecked();
 fireEvent.click(panel.getByRole("checkbox"));
 expect(panel.getByRole("status")).toHaveTextContent("$50.00 realized lifetime revenue per paying customer");
 fireEvent.change(panel.getByLabelText("All paying customers in closed cohort"),{target:{value:"19"}});
 fireEvent.click(panel.getByRole("checkbox"));
 expect(panel.getByRole("status")).toHaveTextContent("Unavailable");
});
