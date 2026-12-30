import { execFileSync } from "node:child_process";
import { createHash } from "node:crypto";
import { mkdirSync, readFileSync, writeFileSync, copyFileSync } from "node:fs";
import { resolve, join } from "node:path";
import { fileURLToPath } from "node:url";

const pinnedDigest = "54c0fc37e752f6e0888460b41f4527c48895ed92f52f746ac71903820174091e";
const [archive, destination, reviewDigest = pinnedDigest, ...extra] = process.argv.slice(2);
if (!archive || !destination || extra.length || !/^[a-f0-9]{64}$/.test(reviewDigest)) {
  throw new Error("Pass a QA archive, a new output directory and any separate reviewed SHA-256.");
}
const digest = createHash("sha256").update(readFileSync(archive)).digest("hex");
if (digest !== reviewDigest) {
  throw new Error("The archive differs from the QA digest supplied for review.");
}

const root = resolve(destination);
const archivePath = resolve(archive);
const members = execFileSync("tar", ["-tzf", archivePath], { encoding: "utf8" }).trim().split("\n");
const listing = execFileSync("tar", ["-tvzf", archivePath], { encoding: "utf8" }).trim().split("\n");
if (members.length !== listing.length ||
    members.some((name) => !/^dist(?:\/[-a-zA-Z0-9._]+)*\/?$/.test(name) ||
      name.split("/").some((part) => part === "." || part === "..")) ||
    listing.some((row) => !/^[-d]/.test(row))) {
  throw new Error("Recovery archive contains an unexpected path or file type.");
}
// A new directory prevents replacing a retained or previously reviewed artifact.
mkdirSync(root, { mode: 0o700 });
execFileSync("tar", ["-xzf", archivePath, "--no-same-owner", "--no-same-permissions", "-C", root]);
const server = join(root, "dist", "server");
const config = JSON.parse(readFileSync(join(server, "wrangler.qa-review.json"), "utf8"));
if (config.name !== "tryumph-qa" || config.main !== "index.js" ||
    config.vars?.APP_ORIGIN !== "https://tryumph-qa.mackenzie-anne-ryan.workers.dev" ||
    config.vars?.SUPABASE_URL !== "https://nrnivekaxbmkkpvyuwyp.supabase.co" ||
    config.r2_buckets || config.queues) {
  throw new Error("The retained config lacks the expected QA-only Worker boundary.");
}
copyFileSync(fileURLToPath(new URL("./qa-forward-recovery.mjs", import.meta.url)), join(server, "recovery-guard.mjs"));
writeFileSync(join(server, "recovery.mjs"), [
  'import { withEnv } from "cloudflare:workers";',
  'import application from "./index.js";',
  'import { createQaForwardRecovery } from "./recovery-guard.mjs";',
  "export default createQaForwardRecovery(application, withEnv);",
  "",
].join("\n"));

config.main = "recovery.mjs";
config.compatibility_flags.push("nodejs_compat_do_not_populate_process_env");
writeFileSync(join(server, "wrangler.recovery-review.json"), JSON.stringify(config, null, 2) + "\n");
console.log("Recovery artifact prepared locally. The reviewed QA archive was preserved.");
