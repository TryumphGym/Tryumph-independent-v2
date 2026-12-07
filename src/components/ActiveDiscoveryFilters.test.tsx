import {render,screen,fireEvent,cleanup} from "@testing-library/react";
import {afterEach,expect,it,vi} from "vitest";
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
