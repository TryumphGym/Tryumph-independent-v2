import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { CreatorAdmin } from "./CreatorAdmin";
import { ProgramAdmin } from "./ProgramAdmin";

const mock = vi.hoisted(() => ({ auth: vi.fn(), role: vi.fn(), programs: vi.fn(), memberships: vi.fn(), from: vi.fn() }));
vi.mock("@/lib/creator.functions", () => ({
  getCreatorAdminReport: mock.memberships,
  approveCreatorTerms: vi.fn(), moderateCreatorOffer: vi.fn(), requestCreatorRefund: vi.fn(),
}));
vi.mock("@/lib/programs.functions", () => ({
  getProgramCommercialTerms: mock.programs,
  approveProgramTerms: vi.fn(), grantExternalProgram: vi.fn(), moderateFitnessProgram: vi.fn(),
  requestProgramRefund: vi.fn(), reviewFitnessProgram: vi.fn(), reviewProgramImage: vi.fn(),
}));
vi.mock("./ProgramDownloads", () => ({ ProgramAssetAdmin: () => null }));
vi.mock("./ProgramOutline", () => ({ ProgramOutline: () => null }));
vi.mock("./PrivateVideoPreview", () => ({ PrivateVideoPreview: () => null }));
vi.mock("./ProgramImagePreview", () => ({ ProgramImagePreview: () => null }));
vi.mock("./ProgramFinancialReport", () => ({ ProgramFinancialReport: () => null }));
vi.mock("@/integrations/supabase/client", () => ({
  supabase: {
    auth: { getUser: mock.auth },
    rpc: () => ({ abortSignal: mock.role }),
    from: mock.from,
  },
}));
beforeEach(() => {
  vi.resetAllMocks();
  mock.auth.mockResolvedValue({ data: { user: { id: "admin" } }, error: null });
  mock.role.mockResolvedValue({ data: true, error: null });
  mock.programs.mockResolvedValue({ enabled: false, ownerCanApprove: false });
  const builder = { select: () => builder, order: () => builder, limit: () => builder, not: () => builder,
    abortSignal: async () => ({ data: [], error: null }) };
  mock.from.mockReturnValue(builder);
});
afterEach(cleanup);

function show(children: React.ReactNode) {
  return render(<QueryClientProvider client={new QueryClient()}>{children}</QueryClientProvider>);
}

it("recovers the program review workspace after a role lookup fails", async () => {
  mock.role.mockResolvedValueOnce({ data: null, error: { message: "offline" } });
  show(<ProgramAdmin owner="admin" />);
  expect(screen.getByRole("status")).toHaveTextContent("Loading program reviews");
  expect(await screen.findByRole("alert")).toHaveTextContent("Could not load program reviews");
  expect(mock.from).not.toHaveBeenCalled();
  fireEvent.click(screen.getByRole("button", { name: "Retry program reviews" }));
  expect(await screen.findByText("No program editions to review.")).toBeVisible();
  expect(mock.programs).toHaveBeenCalledWith({ data: { owner: "admin" }, signal: expect.any(AbortSignal) });
});

it("reads no private queues when the current session differs from the mounted administrator", async () => {
  show(<ProgramAdmin owner="previous-admin" />);
  expect(await screen.findByText("Administrator access is required to review programs.")).toBeVisible();
  expect(mock.role).not.toHaveBeenCalled();
  expect(mock.from).not.toHaveBeenCalled();
  expect(mock.programs).not.toHaveBeenCalled();
});

it("distinguishes unavailable membership records from a confirmed empty review queue", async () => {
  mock.memberships.mockRejectedValueOnce(new Error("offline")).mockResolvedValueOnce({
    offers: [], receipts: [], terms: { enabled: false, commission_bps: 1000 }, ownerCanApprove: false,
  });
  show(<CreatorAdmin owner="admin" />);
  expect(await screen.findByRole("alert")).toHaveTextContent("Could not load membership administration");
  expect(screen.queryByText("No paid membership invoices.")).toBeNull();
  fireEvent.click(screen.getByRole("button", { name: "Retry membership administration" }));
  expect(await screen.findByText("No paid membership invoices.")).toBeVisible();
  expect(screen.queryByLabelText("Moderation / refund reason")).toBeNull();
});
