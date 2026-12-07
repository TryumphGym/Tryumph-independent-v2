// @vitest-environment node
import {readFile} from "node:fs/promises";
import {expect,it,vi} from "vitest";
import {initAnalytics} from "./analytics";
it("does not start browser telemetry merely because a legacy provider key exists",async()=>{
 vi.stubEnv("VITE_POSTHOG_KEY","fixture-not-a-real-key");
 try{
  expect(initAnalytics()).toBeUndefined();
  const [initializer,root]=await Promise.all([
   readFile(new URL("./analytics.ts",import.meta.url),"utf8"),
   readFile(new URL("../routes/__root.tsx",import.meta.url),"utf8"),
  ]);
  expect(initializer).not.toMatch(/import\s+.*posthog|posthog\.init|capture_pageview:/);
  expect(root).not.toContain("initAnalytics(");
 }finally{vi.unstubAllEnvs();}
});
