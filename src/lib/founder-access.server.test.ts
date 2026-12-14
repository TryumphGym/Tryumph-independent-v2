// @vitest-environment node
import { beforeEach, expect, it, vi } from "vitest";
import { requireFounderAccess } from "./founder-access.server";

vi.mock("./runtime-env.server", () => ({runtimeEnv:()=>"founder"}));
const rpc = vi.fn();
const client = {rpc};
beforeEach(() => rpc.mockReset());

it("denies ordinary admins and stale founder account selections before privileged data access", async () => {
  await expect(requireFounderAccess("admin","admin",client)).rejects.toThrow("Founder-only");
  await expect(requireFounderAccess("founder","other",client)).rejects.toThrow("Founder-only");
  expect(rpc).not.toHaveBeenCalled();
});
it("requires an active founder and a successful admin check independently", async () => {
  rpc.mockResolvedValueOnce({data:true}).mockResolvedValueOnce({data:false});
  await expect(requireFounderAccess("founder","founder",client)).rejects.toThrow("Founder-only");
  rpc.mockResolvedValueOnce({data:false}).mockResolvedValueOnce({data:true});
  await expect(requireFounderAccess("founder","founder",client)).rejects.toThrow("Founder-only");
  rpc.mockResolvedValue({data:true});
  await expect(requireFounderAccess("founder","founder",client)).resolves.toBeUndefined();
  expect(rpc).toHaveBeenCalledWith("has_role",{_user_id:"founder",_role:"admin"});
  expect(rpc).toHaveBeenCalledWith("account_can_act",{p_id:"founder",p_content:false});
});
