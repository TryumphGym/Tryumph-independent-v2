import assert from "node:assert/strict";
import { readdirSync, readFileSync } from "node:fs";
import { dirname, relative, resolve } from "node:path";
import { Miniflare, convertV4MiniflareOptions } from "miniflare";

const [configFile, ...extra] = process.argv.slice(2);
if (!configFile || extra.length) throw new Error("Pass one generated local Worker configuration.");
const config = JSON.parse(readFileSync(configFile, "utf8"));
const directory = dirname(resolve(configFile));
const entry = relative(directory, resolve(directory, config.main));
assert(!entry.startsWith(".."), "The Worker entrypoint must be inside the artifact.");
const modules = [entry, ...readdirSync(directory, { recursive: true })
  .filter((path) => path !== entry && /\.(js|mjs)$/.test(path))]
  .map((path) => ({ path: resolve(directory, path), type: "ESModule" }));
const origin = config.vars?.APP_ORIGIN ?? "https://qa-rehearsal.invalid";
const worker = new Miniflare(convertV4MiniflareOptions({
  modulesRoot: directory,
  modules,
  compatibilityDate: config.compatibility_date,
  compatibilityFlags: config.compatibility_flags,
  bindings: { ...config.vars, SUPABASE_SERVICE_ROLE_KEY: "synthetic-service" },
  outboundService: async () => new Response(null, { status: 503 }),
}));

try {
  for (const path of ["/about", "/admin"]) {
    const result = await worker.dispatchFetch(origin + path);
    assert.equal(result.status, 200, `Compiled Worker failed to serve ${path}`);
  }
  if (entry === "recovery.mjs") {
    for (const path of ["/api/public/webhooks/stripe", "/api/bunny-upload"]) {
      const result = await worker.dispatchFetch(origin + path, { method: "POST" });
      assert.equal(result.status, 503, `Recovery Worker failed to hold ${path}`);
      assert.equal(result.headers.get("Retry-After"), "300");
    }
  }
  console.log("Compiled Worker startup and local routes passed. Outbound network was blocked.");
} finally {
  await worker.dispose();
}
