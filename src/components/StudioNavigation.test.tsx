import {cleanup,fireEvent,render,screen} from "@testing-library/react";
import {afterEach,expect,it,vi} from "vitest";
import {useState} from "react";
import {StudioNavigation,StudioSubnav,type StudioSection} from "./StudioNavigation";
afterEach(cleanup);
function Fixture(){
 const [section,setSection]=useState<StudioSection>("Dashboard");
 return <StudioNavigation active={section} verified onSelect={setSection}><p>Current tools for {section}</p></StudioNavigation>;
}
it("searches tool descriptions, recovers empty results and focuses the selected workspace",()=>{
 render(<Fixture/>);
 const search=screen.getByRole("searchbox",{name:"Find a Studio section"});
 fireEvent.change(search,{target:{value:"payout setup"}});
 const choice=screen.getByRole("button",{name:"Earnings & Payouts"});
 fireEvent.click(choice);
 expect(screen.getByRole("heading",{name:"Earnings & Payouts",level:1})).toHaveFocus();
 expect(choice).toHaveAttribute("aria-current","page");
 fireEvent.change(search,{target:{value:"no matching tool fixture"}});
 expect(screen.getByRole("status")).toHaveTextContent("No matching section.");
 fireEvent.click(screen.getByRole("button",{name:"Clear Studio search"}));
 expect(search).toHaveValue("");
 expect(search).toHaveFocus();
});
it("retains compact keyboard focus across repeated section selections",()=>{
 render(<Fixture/>);
 const picker = screen.getByLabelText("Go to section");
 picker.focus();
 fireEvent.change(picker,{target:{value:"Programs"}});
 expect(screen.getByRole("heading",{name:"Programs",level:1})).toHaveAttribute("aria-live", "polite");
 expect(picker).toHaveFocus();
 fireEvent.change(picker,{target:{value:"Settings"}});
 expect(picker).toHaveFocus();
 expect(screen.getByText("Current tools for Settings")).toBeInTheDocument();
});
it("provides distinct labeled section tools with the selected state",()=>{
 const change=vi.fn();
 render(<StudioSubnav active="builder" options={[{id:"builder",label:"Program builder"},{id:"offers",label:"Membership & offers"}]} onSelect={change}/>);
 expect(screen.getByRole("button",{name:"Program builder"})).toHaveAttribute("aria-current","page");
 fireEvent.click(screen.getByRole("button",{name:"Membership & offers"}));
 expect(change).toHaveBeenCalledExactlyOnceWith("offers");
});
