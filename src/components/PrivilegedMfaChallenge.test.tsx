import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";
import { PrivilegedMfaChallenge } from "./PrivilegedMfaChallenge";
const f = vi.hoisted(() => ({ getUser:vi.fn(), listFactors:vi.fn(), challengeAndVerify:vi.fn() }));
vi.mock("@/integrations/supabase/client", () => ({
  supabase:{auth:{getUser:f.getUser,mfa:{listFactors:f.listFactors,challengeAndVerify:f.challengeAndVerify}}},
}));
afterEach(() => { cleanup(); vi.resetAllMocks(); });

it("uses a verified factor, allows retry and rechecks readiness after a verified challenge", async () => {
  const verified = vi.fn();
  f.getUser.mockResolvedValue({data:{user:{id:"admin"}}});
  f.listFactors.mockResolvedValue({data:{totp:[
    {id:"active",status:"verified",friendly_name:"Authenticator"},
    {id:"pending",status:"unverified",friendly_name:"Pending device"},
  ]}});
  f.challengeAndVerify.mockResolvedValueOnce({error:new Error("Wrong code")})
    .mockResolvedValueOnce({data:{user:{id:"admin"}}});
  render(<PrivilegedMfaChallenge owner="admin" onVerified={verified} />);
  const code = await screen.findByLabelText("Six-digit code");
  expect(screen.queryByText("Pending device")).toBeNull();
  const button = screen.getByRole("button",{name:"Verify code"});
  expect(button).toBeDisabled();
  fireEvent.change(code,{target:{value:"123456"}});
  fireEvent.click(button);
  expect(await screen.findByRole("alert")).toHaveTextContent("could not be verified");
  expect(verified).not.toHaveBeenCalled();
  fireEvent.change(code,{target:{value:"654321"}});
  fireEvent.click(button);
  await vi.waitFor(() => expect(verified).toHaveBeenCalledOnce());
  expect(f.challengeAndVerify).toHaveBeenLastCalledWith({factorId:"active",code:"654321"});
});
