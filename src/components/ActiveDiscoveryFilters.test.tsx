import {render,screen,fireEvent,cleanup} from "@testing-library/react";
import {afterEach,expect,it,vi} from "vitest";
import {useState} from "react";
import {ActiveDiscoveryFilters, activeFocusFilters} from "./ActiveDiscoveryFilters";
afterEach(cleanup);
it("renders readable removable filters and a clear-all action, without firing callbacks on render",()=>{
 const remove=vi.fn(),clear=vi.fn();
 const {rerender}=render(<ActiveDiscoveryFilters filters={[{id:"time",label:"Up to 30 minutes",remove}]} clear={clear}/>);
 expect(remove).not.toHaveBeenCalled();expect(clear).not.toHaveBeenCalled();
 fireEvent.click(screen.getByRole("button",{name:"Remove Up to 30 minutes filter"}));
 expect(remove).toHaveBeenCalledTimes(1);
 fireEvent.click(screen.getByRole("button",{name:"Clear all filters"}));
 expect(clear).toHaveBeenCalledTimes(1);
 rerender(<ActiveDiscoveryFilters filters={[]} clear={clear}/>);
 expect(screen.queryByRole("button")).toBeNull();
});

it("names each selected focus separately and removes only the selected value",()=>{
 const remove=vi.fn(),clear=vi.fn();
 render(<ActiveDiscoveryFilters filters={activeFocusFilters(["strength","flexibility","unknown"],remove)} clear={clear}/>);
 expect(screen.getByText("2 active filters")).toBeInTheDocument();
 fireEvent.click(screen.getByRole("button",{name:"Remove Strength training filter"}));
 expect(remove).toHaveBeenCalledExactlyOnceWith("strength");
 expect(screen.getByRole("button",{name:"Remove Flexibility filter"})).toBeInTheDocument();
 expect(clear).not.toHaveBeenCalled();
});

it("restores focus to the next filter, then the main landmark, after keyboard removal",()=>{
 function Fixture(){
  const [values,setValues]=useState(["first","second"]);
  return <main tabIndex={-1}><ActiveDiscoveryFilters filters={values.map(id=>({id,label:id,remove:()=>setValues(old=>old.filter(value=>value!==id))}))} clear={()=>setValues([])}/></main>;
 }
 render(<Fixture/>);
 const first=screen.getByRole("button",{name:"Remove first filter"});
 first.focus();
 fireEvent.click(first);
 const second=screen.getByRole("button",{name:"Remove second filter"});
 expect(second).toHaveFocus();
 fireEvent.click(second);
 expect(screen.getByRole("main")).toHaveFocus();
});
it("returns focus to the main landmark after clearing all focused filters",()=>{
 function Fixture(){
  const [active,setActive]=useState(true);
  return <main tabIndex={-1}><ActiveDiscoveryFilters filters={active?[{id:"time",label:"Time",remove:()=>setActive(false)}]:[]} clear={()=>setActive(false)}/></main>;
 }
 render(<Fixture/>);
 const clear=screen.getByRole("button",{name:"Clear all filters"});
 clear.focus();
 fireEvent.click(clear);
 expect(screen.getByRole("main")).toHaveFocus();
});
