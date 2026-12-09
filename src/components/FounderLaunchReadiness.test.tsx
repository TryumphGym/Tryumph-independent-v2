// @vitest-environment jsdom
import {cleanup,fireEvent,render,screen} from "@testing-library/react";
import {afterEach,expect,it} from "vitest";
import {FounderLaunchReadiness} from "./FounderLaunchReadiness";
afterEach(cleanup);
const report={total:809,reviewed:809,implemented:694,hosted:61,releaseReady:0,blockedImplementation:3,blockedRelease:4,areas:[{name:"Founder HQ",total:40,reviewed:40,implemented:39,hosted:0}]};
it("defaults to the founder's 90 percent target and recalculates without changing evidence",()=>{
 render(<FounderLaunchReadiness report={report}/>);
 expect(screen.getByRole("status")).toHaveTextContent("35 requirements to the 90% implementation milestone (729 of 809)");
 fireEvent.change(screen.getByLabelText("Implementation milestone"),{target:{value:"95"}});
 expect(screen.getByRole("status")).toHaveTextContent("75 requirements to the 95% implementation milestone (769 of 809)");
 fireEvent.change(screen.getByLabelText("Implementation milestone"),{target:{value:"80"}});
 expect(screen.getByRole("status")).toHaveTextContent("0 requirements to the 80% implementation milestone");
 expect(screen.getByRole("progressbar",{name:"Overall documented implementation"})).toHaveAttribute("value","694");
 expect(screen.getByText("0 of 809")).toBeInTheDocument();
});
it("does not invent readiness or show a milestone count without evidence",()=>{
 render(<FounderLaunchReadiness report={null}/>);
 expect(screen.getByRole("status")).toHaveTextContent("Readiness evidence unavailable");
 expect(screen.queryByLabelText("Implementation milestone")).toBeNull();
});
