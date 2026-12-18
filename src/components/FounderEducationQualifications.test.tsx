import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { fireEvent, render, screen } from "@testing-library/react";
import { expect, it, vi } from "vitest";
import { FounderEducationQualifications } from "./FounderEducationQualifications";

const io = vi.hoisted(() => ({ read: vi.fn(), change: vi.fn() }));
vi.mock("@/lib/education-qualifications.functions", () => ({
  readEducationQualifications: io.read,
  changeEducationQualification: io.change,
}));

it("loads the exact account after explicit search and confirms revocation before sending it", async () => {
  const owner = "30000000-0000-4000-8000-000000000001";
  const subject = "30000000-0000-4000-8000-000000000002";
  const id = "30000000-0000-4000-8000-000000000003";
  io.read.mockResolvedValue({
    name: "Synthetic trainer", role: "trainer",
    records: [{ id, kind: "author", scope: "fitness_education", expiresAt: "2099-01-01T00:00:00Z", revokedAt: null }],
  });
  io.change.mockResolvedValue(id);
  render(<QueryClientProvider client={new QueryClient()}>
    <FounderEducationQualifications owner={owner} />
  </QueryClientProvider>);
  const disclosure = screen.getByText("Education qualifications").closest("details")!;
  disclosure.open = true;
  fireEvent(disclosure, new Event("toggle"));
  fireEvent.change(await screen.findByLabelText("Exact account ID"), { target: { value: subject } });
  expect(io.read).not.toHaveBeenCalled();
  fireEvent.click(screen.getByRole("button", { name: "Find qualifications" }));
  fireEvent.click(await screen.findByRole("button", { name: "Revoke author qualification" }));
  expect(io.change).not.toHaveBeenCalled();
  fireEvent.click(screen.getByRole("button", { name: "Confirm revocation" }));
  expect(await screen.findByText("Qualification revoked.")).toBeVisible();
  expect(io.read).toHaveBeenCalledWith({ data: { owner, subject } });
  expect(io.change).toHaveBeenCalledExactlyOnceWith({ data: {
    owner, subject, kind: "author", action: "revoke", qualification: id, requestId: expect.any(String),
  } });
});
