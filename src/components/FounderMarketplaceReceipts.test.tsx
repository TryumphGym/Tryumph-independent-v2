// @vitest-environment jsdom
import {cleanup,render,screen,within} from "@testing-library/react";
import {afterEach,expect,it} from "vitest";
import {FounderMarketplaceReceipts} from "./FounderMarketplaceReceipts";
afterEach(cleanup);
it("distinguishes zero source records, unknown fees, actual revenue, profit and cash flow",()=>{
 render(<FounderMarketplaceReceipts report={{from:"2026-11-01T00:00:00Z",until:"2026-12-01T00:00:00Z",rows:[{source:"programs",receipts:1,gross:1000,refunds:200,knownFees:0,missingFees:1},{source:"checkout",receipts:0,gross:0,refunds:0,knownFees:0,missingFees:0}]}}/>);
 expect(screen.getByText("$10.00")).toBeInTheDocument();
 expect(screen.getByText("$0.00 · incomplete")).toBeInTheDocument();
 expect(screen.getByText("No receipt records in this period.")).toBeInTheDocument();
 const accounting=screen.getByRole("region",{name:"Accounting measures"});
 for(const text of ["Actual platform revenue","Trainer obligations","Profit by revenue stream","Accounting profit","Cash flow"])expect(within(accounting).getByText(text)).toBeInTheDocument();
 expect(within(accounting).getByText("Unavailable — recognized revenue less expenses")).toBeInTheDocument();
 expect(within(accounting).getByText("Unavailable — cash receipts less cash disbursements")).toBeInTheDocument();
});


it("never presents acquisition cost or lifetime value as zero when there are no recorded purchases",()=>{
 render(<FounderMarketplaceReceipts report={{from:"2026-11-01T00:00:00Z",until:"2026-12-01T00:00:00Z",rows:[]}}/>);
 const accounting=screen.getByRole("region",{name:"Accounting measures"});
 expect(within(accounting).getByText("Customer acquisition cost")).toBeInTheDocument();
 expect(within(accounting).getByText("Unavailable — attributable acquisition and reconciled channel spend required")).toBeInTheDocument();
 expect(within(accounting).getByText("Customer lifetime value")).toBeInTheDocument();
 expect(within(accounting).getByText("Unavailable — mature cohorts and reconciled net revenue required")).toBeInTheDocument();
});
