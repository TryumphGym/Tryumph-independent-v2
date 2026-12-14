// @vitest-environment node
import { expect, it } from "vitest";
import { isBoundedStorageGrant } from "./storage-grant.server";

it("binds playback grants to the configured origin, exact object and entitlement deadline", () => {
  const origin = "https://fixture.invalid";
  const expiry = Math.floor(Date.now() / 1000) + 60;
  const jwt = (exp: number) => `fixture.${Buffer.from(JSON.stringify({exp})).toString("base64url")}.test`;
  const path = "/storage/v1/object/sign/videos/trainer/fixture%20name.mp4";
  const verify = (url: string) => isBoundedStorageGrant(url, origin, "videos", "trainer/fixture name.mp4", expiry * 1000);
  expect(verify(`${origin}${path}?token=${jwt(expiry)}`)).toBe(true);
  expect(verify(`https://other.invalid${path}?token=${jwt(expiry)}`)).toBe(false);
  expect(verify(`${origin}${path.replace("/videos/", "/private/")}?token=${jwt(expiry)}`)).toBe(false);
  expect(verify(`${origin}${path}?token=${jwt(expiry + 1)}`)).toBe(false);
  expect(verify(`${origin}${path}?token=${jwt(expiry - 120)}`)).toBe(false);
});
