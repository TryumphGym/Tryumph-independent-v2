import { act, fireEvent, render, screen } from "@testing-library/react";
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

it("aborts an in-flight private export on account change and never downloads the old payload", async () => {
  api.rpc.mockReset();
  api.getUser.mockReset();
  let resolve!: (value: {data:object;error:null}) => void;
  let signal: AbortSignal | undefined;
  api.rpc.mockReturnValue({
    abortSignal: (s: AbortSignal) => {
      signal=s;
      return new Promise<{data:object;error:null}>(done=>{resolve=done;});
    },
  });
  api.getUser.mockResolvedValue({data:{user:{id:"member-a"}},error:null});
  const oldCreate=URL.createObjectURL;
  const create=vi.fn(()=>"blob:private");
  URL.createObjectURL=create;
  const view=render(<MemberFitnessDataExport userId="member-a"/>);
  try {
    const button=screen.getByRole("button",{name:"Download fitness data"});
    fireEvent.click(button);
    fireEvent.click(button);
    expect(api.rpc).toHaveBeenCalledTimes(1);
    expect(signal?.aborted).toBe(false);
    view.rerender(<MemberFitnessDataExport userId="member-b"/>);
    expect(signal?.aborted).toBe(true);
    await act(async()=>{resolve({data:{goals:[{title:"Old account private data"}]},error:null});});
    expect(create).not.toHaveBeenCalled();
    expect(api.getUser).not.toHaveBeenCalled();
    expect(screen.queryByText("Your download was started.")).toBeNull();
    expect(screen.getByRole("button",{name:"Download fitness data"})).toBeTruthy();
  } finally {
    view.unmount();
    URL.createObjectURL=oldCreate;
  }
});
