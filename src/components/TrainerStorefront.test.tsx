import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import {
  fireEvent,
  render,
  screen,
  waitFor,
  within,
} from "@testing-library/react";
import { expect, it, vi } from "vitest";
import { TrainerStorefront } from "./TrainerStorefront";

const api = vi.hoisted(() => ({
  fetch: vi.fn(),
  getSession: vi.fn(),
  rpc: vi.fn(),
}));
vi.mock("@/integrations/supabase/client", () => ({
  supabase: {
    auth: { getSession: api.getSession },
    rpc: api.rpc,
    from: () => {
      let trainerId = "";
      const builder = {
        select: () => builder,
        eq: (column: string, value: string) => {
          if (column === "trainer_id") trainerId = value;
          return builder;
        },
        order: () => builder,
        abortSignal: (signal: AbortSignal) => api.fetch(trainerId, signal),
      };
      return builder;
    },
  },
}));
it("shows affiliate commission disclosure next to eligible outbound links and isolates trainer listings", async () => {
  const items = [
    {
      id: "affiliate",
      title: "Resistance band",
      item_type: "affiliate",
      external_url: "https://seller.example/affiliate",
    },
    {
      id: "product",
      title: "Trainer’s guide",
      item_type: "product",
      external_url: "https://seller.example/guide",
    },
    {
      id: "unsafe",
      title: "Invalid destination",
      item_type: "affiliate",
      external_url: "javascript:alert(1)",
    },
  ].map((item) => ({
    ...item,
    description: "",
    image_url: null,
    price_cents: 0,
  }));
  api.fetch.mockImplementation(async (id: string) => ({
    data: id === "first" ? items : [],
    error: null,
  }));
  const client = new QueryClient();
  const view = (trainerId: string) => (
    <QueryClientProvider client={client}>
      <TrainerStorefront trainerId={trainerId} />
    </QueryClientProvider>
  );
  const result = render(view("first"));
  const affiliate = await screen.findByRole("link", {
    name: /Resistance band/,
  });
  expect(
    within(affiliate).getByText(/The trainer may earn a commission/),
  ).toBeInTheDocument();
  expect(affiliate).toHaveAttribute("href", "https://seller.example/affiliate");
  expect(affiliate).toHaveAttribute("rel", "noopener noreferrer sponsored");
  const product = screen.getByRole("link", { name: /Trainer’s guide/ });
  expect(
    within(product).queryByText(/may earn a commission/),
  ).not.toBeInTheDocument();
  expect(screen.queryByText("Invalid destination")).not.toBeInTheDocument();
  api.getSession.mockResolvedValueOnce({ data: { session: null } });
  expect(fireEvent.click(affiliate)).toBe(true);
  await waitFor(() => expect(api.getSession).toHaveBeenCalledOnce());
  expect(api.rpc).not.toHaveBeenCalled();

  api.getSession.mockResolvedValue({
    data: { session: { user: { id: "visitor" } } },
  });
  api.rpc.mockRejectedValueOnce(new Error("Analytics unavailable"));
  expect(fireEvent.click(affiliate)).toBe(true);
  await waitFor(() =>
    expect(api.rpc).toHaveBeenCalledWith("record_trainer_store_click", {
      p_item: "affiliate",
    }),
  );
  fireEvent(product, new MouseEvent("auxclick", { bubbles: true, button: 1 }));
  await waitFor(() =>
    expect(api.rpc).toHaveBeenCalledWith("record_trainer_store_click", {
      p_item: "product",
    }),
  );
  expect(api.rpc).toHaveBeenCalledTimes(2);
  result.rerender(view("second"));
  expect(screen.queryByText("Resistance band")).not.toBeInTheDocument();
});


it("distinguishes a failed storefront request from an empty store and retries", async () => {
  api.fetch.mockReset();
  api.fetch.mockResolvedValueOnce({data:null,error:new Error("offline")});
  api.fetch.mockResolvedValueOnce({data:[{
    id:"recovered", title:"Recovered listing", description:"", price_cents:0,
    item_type:"product", external_url:"https://seller.example/recovered", image_url:null,
  }],error:null});
  const client = new QueryClient();
  render(<QueryClientProvider client={client}><TrainerStorefront trainerId="retry-owner" /></QueryClientProvider>);
  expect(await screen.findByRole("alert")).toHaveTextContent("Trainer store unavailable");
  fireEvent.click(screen.getByRole("button",{name:"Retry store"}));
  expect(await screen.findByRole("link",{name:/Recovered listing/})).toBeInTheDocument();
  expect(screen.queryByRole("alert")).not.toBeInTheDocument();
});
