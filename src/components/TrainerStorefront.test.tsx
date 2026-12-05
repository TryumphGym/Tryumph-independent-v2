import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { render, screen, within } from "@testing-library/react";
import { expect, it, vi } from "vitest";
import { TrainerStorefront } from "./TrainerStorefront";

const api = vi.hoisted(() => ({ fetch: vi.fn() }));
vi.mock("@/integrations/supabase/client", () => ({
  supabase: {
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
  result.rerender(view("second"));
  expect(screen.queryByText("Resistance band")).not.toBeInTheDocument();
});
