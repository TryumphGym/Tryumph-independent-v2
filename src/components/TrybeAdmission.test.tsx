import {
  cleanup,
  fireEvent,
  render,
  screen,
  waitFor,
} from "@testing-library/react";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { TrybeAdmission } from "./TrybeAdmission";

const mocks = vi.hoisted(() => ({ rpc: vi.fn() }));
vi.mock("@/integrations/supabase/client", () => ({
  supabase: { rpc: mocks.rpc },
}));

beforeEach(() => {
  mocks.rpc.mockReset();
});
afterEach(cleanup);

function renderAdmission() {
  const onOpenJoin = vi.fn();
  const onMembershipChanged = vi.fn();
  render(
    <TrybeAdmission
      trybe="qa-private"
      signedIn
      joined={false}
      membershipsReady
      onOpenJoin={onOpenJoin}
      onLeave={() => {}}
      onMembershipChanged={onMembershipChanged}
    />,
  );
  return { onOpenJoin, onMembershipChanged };
}

it("requests access to a private Trybe without going through direct join", async () => {
  let status: string | null = null;
  mocks.rpc.mockImplementation(async (name: string) => {
    if (name === "request_trybe_join") {
      status = "pending";
      return { data: status, error: null };
    }
    return {
      data: [{ mode: "approval", status, can_review: false }],
      error: null,
    };
  });
  const { onOpenJoin, onMembershipChanged } = renderAdmission();
  fireEvent.click(
    await screen.findByRole("button", { name: "Request to join" }),
  );
  expect(
    await screen.findByText("Membership request pending"),
  ).toBeInTheDocument();
  expect(mocks.rpc).toHaveBeenCalledWith("request_trybe_join", {
    p_trybe: "qa-private",
  });
  expect(onOpenJoin).not.toHaveBeenCalled();
  status = "joined";
  fireEvent.click(
    screen.getByRole("button", { name: "Check membership status" }),
  );
  expect(await screen.findByText("Membership approved")).toBeInTheDocument();
  expect(onMembershipChanged).toHaveBeenCalledTimes(2);
});

it("shows a retryable reviewer error without removing the pending applicant", async () => {
  mocks.rpc.mockImplementation(async (name: string) => {
    if (name === "review_trybe_join_request")
      return { error: new Error("Fixture error") };
    if (name === "list_trybe_join_requests")
      return {
        data: [
          { applicant_id: "member-id", applicant_name: "Synthetic member" },
        ],
        error: null,
      };
    return {
      data: [{ mode: "approval", status: "joined", can_review: true }],
      error: null,
    };
  });
  renderAdmission();
  const approve = await screen.findByRole("button", {
    name: "Approve request from Synthetic member",
  });
  fireEvent.click(approve);
  expect(await screen.findByRole("alert")).toHaveTextContent(
    "Could not decide this request.",
  );
  await waitFor(() => expect(approve).toBeEnabled());
  expect(mocks.rpc).toHaveBeenCalledWith("review_trybe_join_request", {
    p_trybe: "qa-private",
    p_applicant: "member-id",
    p_approve: true,
  });
});
