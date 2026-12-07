import {render,screen,fireEvent,cleanup} from "@testing-library/react";
import {afterEach,expect,it,vi} from "vitest";
import {ActiveDiscoveryFilters} from "./ActiveDiscoveryFilters";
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
