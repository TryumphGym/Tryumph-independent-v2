// @vitest-environment jsdom
import {cleanup,render,screen,within} from "@testing-library/react";
import {afterEach,expect,it} from "vitest";
import {FounderMemberActivation} from "./FounderMemberActivation";
afterEach(cleanup);
it("shows the signup and activated denominators separately and does not invent a missing cohort",()=>{
 const base={cohortStart:"2026-10-01",cohortEnd:"2026-10-30"};
 const {rerender}=render(<FounderMemberActivation activity={{...base,cohort:{signups:20,activated:10,returned:4,visitedThenActivated:8}}}/>);
 const region=screen.getByRole("region",{name:"Member product activation"});
 expect(within(region).getByText("50%")).toBeInTheDocument();
 expect(within(region).getAllByText("40%")).toHaveLength(2);
 expect(within(region).getByText("8 of 20 signups")).toBeInTheDocument();
 expect(within(region).getByText("4 of 10 first-week users")).toBeInTheDocument();
 rerender(<FounderMemberActivation activity={{...base,cohort:null}}/>);
 expect(screen.getByText(/At least 10 current member signups/)).toBeInTheDocument();
 expect(screen.queryByText("50%")).not.toBeInTheDocument();
 rerender(<FounderMemberActivation activity={null}/>);
 expect(screen.getByRole("status")).toHaveTextContent("Product activation report unavailable");
});
