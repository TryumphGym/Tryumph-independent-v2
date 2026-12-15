// @vitest-environment jsdom
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";
import { CreatorSessionSummary, type SessionSummary } from "./CreatorSessionSummary";
import { ProgramFinancialReport } from "./ProgramFinancialReport";

vi.mock("@/lib/programs.functions", () => ({
  getProgramAdminReport: async () => ({
    gbPerHour: null, usdPerGb: null, usdPerThousandSessions: null,
    rows: [{
      program_id: "synthetic-program", title: "Synthetic program", sales: 0,
      gross_cents: 0, refunded_cents: 0, processing_cents: 0, trainer_cents: 0,
      platform_cents: 0, held_orders: 0, reported_seconds: 0, playback_sessions: 0,
    }],
  }),
}));

afterEach(cleanup);

it("allows keyboard focus on the financial table and identifies its header axes", async () => {
  render(<QueryClientProvider client={new QueryClient()}><ProgramFinancialReport owner="admin" /></QueryClientProvider>);
  fireEvent.click(screen.getByText("Program sales, Tryumph revenue and estimated delivery costs"));
  const region = await screen.findByRole("region", { name: "Program financial results" });
  expect(region.tabIndex).toBe(0);
  region.focus();
  expect(document.activeElement).toBe(region);
  expect(within(region).getByRole("columnheader", { name: "Sales" }).getAttribute("scope")).toBe("col");
  expect(within(region).getByRole("rowheader", { name: "Synthetic program" }).getAttribute("scope")).toBe("row");
});

it("provides a named keyboard focus target for the attendance comparison", () => {
  const summary: SessionSummary = {
    liveRegistrations: 4, liveAttendances: 3, liveClassesCancelled: 0,
    repeatLiveAttendees: null, privateBooked: 0, privateDelivered: 0,
    privateCancelled: 0, privateRefunded: 0,
  };
  render(<CreatorSessionSummary summary={summary} previous={summary} failed={false} />);
  fireEvent.click(screen.getByText("Compare with the preceding reporting period"));
  const region = screen.getByRole("region", { name: "Attendance and booking period comparison" });
  expect(region.tabIndex).toBe(0);
  region.focus();
  expect(document.activeElement).toBe(region);
  expect(within(region).getByRole("rowheader", { name: "Live attendances" })).toBeDefined();
});
