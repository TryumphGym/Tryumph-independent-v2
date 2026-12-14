// @vitest-environment jsdom
import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { Contact } from "../routes/contact";
const api=vi.hoisted(()=>({send:vi.fn(),session:vi.fn()}));
vi.mock("@tanstack/react-router",()=>({createFileRoute:()=> (config:unknown)=>config,Link:({children}:{children:import("react").ReactNode})=><a href="/account">{children}</a>}));
vi.mock("@/lib/contact.functions",()=>({sendContactMessage:api.send}));
vi.mock("@/integrations/supabase/client",()=>({supabase:{auth:{getSession:api.session}}}));
beforeEach(()=>{api.send.mockReset();api.session.mockReset();});
afterEach(cleanup);
it("public support can submit without authentication and locks the submitted draft",async()=>{
  let finish!:(value:unknown)=>void;
  api.send.mockImplementation(()=>new Promise(resolve=>{finish=resolve;}));
  render(<Contact/>);
  fireEvent.change(screen.getByLabelText("Your email"),{target:{value:"member@example.invalid"}});
  fireEvent.change(screen.getByLabelText("Message"),{target:{value:"Please help with this account."}});
  fireEvent.click(screen.getByRole("button",{name:"Send message"}));
  expect(screen.getByLabelText("Message")).toBeDisabled();
  expect(screen.getByLabelText("Reason for contacting us")).toBeDisabled();
  expect(api.session).not.toHaveBeenCalled();
  expect(api.send).toHaveBeenCalledOnce();
  await act(async()=>finish({ok:true}));
  expect(screen.getByText("Your message was submitted!")).toBeInTheDocument();
});
it("requires a signed-in account for refund requests and discards an old reference after changing topics",async()=>{
  api.session.mockResolvedValue({data:{session:null}});
  render(<Contact/>);
  fireEvent.change(screen.getByLabelText("Your email"),{target:{value:"member@example.invalid"}});
  const topic=screen.getByLabelText("Reason for contacting us");
  fireEvent.change(topic,{target:{value:"Refund request"}});
  fireEvent.change(screen.getByLabelText("Booking or transaction reference (optional)"),{target:{value:"old-booking"}});
  fireEvent.change(screen.getByLabelText("Message"),{target:{value:"Please help with this booking."}});
  fireEvent.click(screen.getByRole("button",{name:"Send message"}));
  expect(await screen.findByRole("alert")).toHaveTextContent("Please sign in");
  expect(api.send).not.toHaveBeenCalled();
  fireEvent.change(topic,{target:{value:"General question"}});
  fireEvent.change(topic,{target:{value:"Refund request"}});
  expect(screen.getByLabelText("Booking or transaction reference (optional)")).toHaveValue("");
});

it("opens a categorized data access request without including account data automatically", () => {
  render(<Contact initialTopic="Privacy or data request" />);
  expect(screen.getByLabelText("Reason for contacting us")).toHaveValue("Privacy or data request");
  expect(screen.getByText(/verify your identity/i)).toBeInTheDocument();
  expect(screen.getByLabelText("Message")).toHaveValue("");
  expect(api.send).not.toHaveBeenCalled();
});
