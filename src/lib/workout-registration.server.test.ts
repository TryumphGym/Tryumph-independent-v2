import { afterEach,expect,it,vi } from "vitest";
const fixtures=vi.hoisted(()=>({getUser:vi.fn(),profile:vi.fn(),allowed:vi.fn()}));
vi.mock("@/integrations/supabase/client.server",()=>({supabaseAdmin:{
  auth:{getUser:fixtures.getUser},
  from:()=>({select:()=>({eq:()=>({maybeSingle:fixtures.profile})})}),
  rpc:fixtures.allowed,
}}));
import { requireRegisteredWorkoutViewer } from "./workout-registration.server";
afterEach(()=>vi.resetAllMocks());
it("rejects guests, invalid tokens, anonymous sessions and restricted or missing profiles",async()=>{
  const token="Bearer fixture-token";
  for(const header of [null,"Basic fixture","Bearer ","Bearer foo bar"]) await expect(requireRegisteredWorkoutViewer(header)).rejects.toThrow(/Free account registration required/);
  expect(fixtures.getUser).not.toHaveBeenCalled();
  fixtures.getUser.mockResolvedValue({data:{user:null},error:new Error("invalid token")});
  await expect(requireRegisteredWorkoutViewer(token)).rejects.toThrow(/Free account registration required/);
  fixtures.getUser.mockResolvedValue({data:{user:{id:"member",is_anonymous:true}},error:null});
  await expect(requireRegisteredWorkoutViewer(token)).rejects.toThrow(/Free account registration required/);
  fixtures.getUser.mockResolvedValue({data:{user:{id:"member",is_anonymous:false}},error:null});
  fixtures.profile.mockResolvedValue({data:null,error:null});
  fixtures.allowed.mockResolvedValue({data:true,error:null});
  await expect(requireRegisteredWorkoutViewer(token)).rejects.toThrow(/Free account registration required/);
  fixtures.profile.mockResolvedValue({data:{id:"member"},error:null});
  fixtures.allowed.mockResolvedValue({data:false,error:null});
  await expect(requireRegisteredWorkoutViewer(token)).rejects.toThrow(/Free account registration required/);
  fixtures.allowed.mockResolvedValue({data:true,error:null});
  await expect(requireRegisteredWorkoutViewer(token)).resolves.toBe("member");
  expect(fixtures.allowed).toHaveBeenLastCalledWith("account_can_act",{p_id:"member",p_content:false});
});
