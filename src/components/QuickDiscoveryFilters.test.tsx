// @vitest-environment jsdom
import {cleanup,fireEvent,render,screen} from "@testing-library/react";
import {afterEach,expect,it,vi} from "vitest";
import {QuickDiscoveryFilters} from "./QuickDiscoveryFilters";
afterEach(cleanup);
it("exposes named toggle state and sends only explicit selections",()=>{
 const change=vi.fn();
 const r=render(<QuickDiscoveryFilters label="Quick test filters" value="all" options={[["all","All"],["short","Short"]]} onChange={change}/>);
 expect(screen.getByRole("group",{name:"Quick test filters"})).toBeInTheDocument();
 expect(screen.getByRole("button",{name:"All"})).toHaveAttribute("aria-pressed","true");
 fireEvent.click(screen.getByRole("button",{name:"Short"}));
 expect(change).toHaveBeenCalledWith("short");
 r.rerender(<QuickDiscoveryFilters label="Quick test filters" value="short" options={[["all","All"],["short","Short"]]} onChange={change}/>);
 expect(screen.getByRole("button",{name:"Short"})).toHaveAttribute("aria-pressed","true");
});
