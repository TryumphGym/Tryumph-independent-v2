// @vitest-environment jsdom
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";
import { AdminSponsorCampaigns } from "./AdminSponsorCampaigns";

const api = vi.hoisted(() => ({ list: vi.fn(), save: vi.fn() }));
vi.mock("@/lib/sponsor-admin.functions", () => ({
  listSponsorCampaigns: api.list,
  saveSponsorCampaign: api.save,
}));
afterEach(() => { cleanup(); vi.resetAllMocks(); });
function renderCampaigns() {
  const client = new QueryClient();
  render(<QueryClientProvider client={client}><AdminSponsorCampaigns owner="founder-a" /></QueryClientProvider>);
}

it("shows pending, error and actual empty results without enabling a stale campaign action", async () => {
  let reject!: (reason: unknown) => void;
  api.list.mockImplementationOnce(() => new Promise((_, fail) => { reject = fail; })).mockResolvedValue([]);
  renderCampaigns();
  expect(screen.getByRole("status")).toHaveTextContent("Loading sponsor campaigns");
  expect(screen.queryByRole("button", { name: "Add sponsor campaign" })).not.toBeInTheDocument();
  await act(async () => reject(new Error("Synthetic forbidden read")));
  expect(await screen.findByRole("alert")).toHaveTextContent("Could not load sponsor campaigns");
  expect(screen.queryByText("No sponsor campaigns yet.")).not.toBeInTheDocument();
  fireEvent.click(screen.getByRole("button", { name: "Retry sponsor campaigns" }));
  expect(await screen.findByText("No sponsor campaigns yet.")).toBeVisible();
  expect(api.list).toHaveBeenLastCalledWith({ data: { owner: "founder-a" } });
  expect(api.save).not.toHaveBeenCalled();
});

it("persists one inactive draft and refreshes the list without activating delivery", async () => {
  api.list.mockResolvedValue([]);
  api.save.mockResolvedValue({ ok: true });
  renderCampaigns();
  fireEvent.change(await screen.findByRole("textbox", { name: "Sponsor name" }), { target: { value: "Synthetic draft" } });
  fireEvent.change(screen.getByRole("textbox", { name: "Sponsor creative URL" }), { target: { value: "https://example.invalid/art.png" } });
  fireEvent.change(screen.getByRole("textbox", { name: "Sponsor destination URL" }), { target: { value: "https://example.invalid/" } });
  fireEvent.click(screen.getByRole("button", { name: "Add sponsor campaign" }));
  expect(await screen.findByText("Draft saved as inactive.")).toBeVisible();
  expect(api.save).toHaveBeenCalledExactlyOnceWith({ data: {
    owner: "founder-a", title: "Synthetic draft", creativeType: "image", active: false,
    creativeUrl: "https://example.invalid/art.png", destinationUrl: "https://example.invalid/",
  } });
});
