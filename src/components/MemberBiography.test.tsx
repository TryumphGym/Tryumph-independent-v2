import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { expect, it, vi } from "vitest";
import { MemberBiographyEditor } from "./MemberBiography";

const { rpc } = vi.hoisted(() => ({ rpc: vi.fn() }));
vi.mock("@/integrations/supabase/client", () => ({ supabase: { rpc } }));

it("loads privately, explicitly shares, and clears account A’s draft on an account switch", async () => {
  rpc.mockReset();
  rpc
    .mockResolvedValueOnce({
      data: {
        biography: "Account A synthetic biography",
        shareWithFriends: false,
      },
    })
    .mockResolvedValueOnce({ data: null })
    .mockResolvedValueOnce({ data: null });

  const { rerender } = render(<MemberBiographyEditor key="a" memberId="a" />);
  await screen.findByDisplayValue("Account A synthetic biography");
  const consent = screen.getByRole("checkbox", {
    name: /share this biography/i,
  });
  expect(consent).not.toBeChecked();
  fireEvent.click(consent);
  fireEvent.click(screen.getByRole("button", { name: "Save biography" }));
  await screen.findByText("Biography saved.");
  expect(rpc).toHaveBeenCalledWith("save_member_biography", {
    p_biography: "Account A synthetic biography",
    p_share_with_friends: true,
  });

  rerender(<MemberBiographyEditor key="b" memberId="b" />);
  expect(
    screen.queryByDisplayValue("Account A synthetic biography"),
  ).not.toBeInTheDocument();
  await waitFor(() =>
    expect(screen.getByLabelText("About me (optional)")).toHaveValue(""),
  );
  expect(screen.getByRole("checkbox")).not.toBeChecked();
});
