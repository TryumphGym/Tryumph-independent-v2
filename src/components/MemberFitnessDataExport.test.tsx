import { fireEvent, render, screen } from "@testing-library/react";
import { expect, it, vi } from "vitest";
import { MemberFitnessDataExport } from "./MemberFitnessDataExport";

const api = vi.hoisted(() => ({ rpc: vi.fn(), getUser: vi.fn() }));
vi.mock("@/integrations/supabase/client", () => ({
  supabase: { rpc: api.rpc, auth: { getUser: api.getUser } },
}));

it("checks the active account before allowing the fitness export to download", async () => {
  api.rpc.mockReturnValue({
    abortSignal: async () => ({
      data: { goals: [{ title: "Personal goal" }] },
      error: null,
    }),
  });
  api.getUser.mockResolvedValueOnce({
    data: { user: { id: "other" } },
    error: null,
  });
  api.getUser.mockResolvedValueOnce({
    data: { user: { id: "member" } },
    error: null,
  });
  const createObjectURL = vi.fn(() => "blob:fitness");
  const revokeObjectURL = vi.fn();
  const oldCreate = URL.createObjectURL;
  const oldRevoke = URL.revokeObjectURL;
  URL.createObjectURL = createObjectURL;
  URL.revokeObjectURL = revokeObjectURL;
  const click = vi
    .spyOn(HTMLAnchorElement.prototype, "click")
    .mockImplementation(() => {});
  const view = render(<MemberFitnessDataExport userId="member" />);
  try {
    fireEvent.click(
      screen.getByRole("button", { name: "Download fitness data" }),
    );
    await screen.findByRole("alert");
    expect(createObjectURL).not.toHaveBeenCalled();
    fireEvent.click(
      screen.getByRole("button", { name: "Download fitness data" }),
    );
    await screen.findByText("Your download was started.");
    expect(api.rpc).toHaveBeenCalledWith("export_my_fitness_data", {
      p_account: "member",
    });
    expect(createObjectURL).toHaveBeenCalledTimes(1);
    expect(click).toHaveBeenCalledTimes(1);
  } finally {
    view.unmount();
    click.mockRestore();
    URL.createObjectURL = oldCreate;
    URL.revokeObjectURL = oldRevoke;
  }
});
