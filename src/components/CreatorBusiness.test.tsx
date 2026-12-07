import {
  cleanup,
  fireEvent,
  render,
  screen,
  waitFor,
} from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";
import { AudienceDemandInsights, CreatorAnalytics } from "./CreatorBusiness";

const mock = vi.hoisted(() => ({ account: "trainer-a", rpc: vi.fn() }));
vi.mock("@/lib/community", () => ({ useUserId: () => mock.account }));
vi.mock("@/integrations/supabase/client", () => ({
  supabase: { rpc: mock.rpc },
}));

afterEach(() => {
  cleanup();
  mock.rpc.mockReset();
  mock.account = "trainer-a";
});

it("retries demand reporting and drops the previous trainer's report on account switch", async () => {
  const report = {
    data: {
      sufficient: true,
      rows: [
        {
          topic: { term: "Synthetic trainer demand", tags: [], equipment: [] },
          events: 25,
          members: 20,
        },
      ],
    },
    error: null,
  };
  mock.rpc
    .mockResolvedValueOnce({ error: { message: "Report unavailable" } })
    .mockResolvedValueOnce(report)
    .mockReturnValueOnce(new Promise(() => {}));
  const view = render(<AudienceDemandInsights />);
  expect(await screen.findByRole("alert")).toHaveTextContent(
    "Report unavailable",
  );
  fireEvent.click(screen.getByRole("button", { name: "Retry report" }));
  expect(
    await screen.findByText("Synthetic trainer demand"),
  ).toBeInTheDocument();

  mock.account = "trainer-b";
  view.rerender(<AudienceDemandInsights />);
  expect(
    screen.queryByText("Synthetic trainer demand"),
  ).not.toBeInTheDocument();
  expect(screen.getByRole("status")).toHaveTextContent(
    "Loading privacy-protected insights",
  );
});

it("includes the entire local through date in the report's exclusive endpoint", async () => {
  mock.rpc.mockResolvedValue({ error: { message: "Synthetic test response" } });
  render(<CreatorAnalytics />);
  fireEvent.change(screen.getByLabelText("Reporting period"), {
    target: { value: "custom" },
  });
  fireEvent.change(screen.getByLabelText("From"), {
    target: { value: "2026-12-06" },
  });
  fireEvent.change(screen.getByLabelText("Through"), {
    target: { value: "2026-12-06" },
  });
  await waitFor(() =>
    expect(mock.rpc).toHaveBeenCalledWith("creator_business_report_for_account", {
      p_owner:"trainer-a",
      p_start: new Date(2026, 11, 6).toISOString(),
      p_end: new Date(2026, 11, 7).toISOString(),
    }),
  );
});
