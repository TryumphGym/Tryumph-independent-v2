# January 1 launch QA

This report preserves the December 2 evidence. Use the [January 1 completion plan](JANUARY_1_COMPLETION_PLAN.md) for the current launch decision and founder sessions.

**NO-GO for January 1, 2027.** QA run dated December 2, 2026. Local development and an authorized catalog inspection advanced the launch mission. Isolated provider acceptance, deployment confirmation, and dates for any enablement remain open. Production received read-only catalog queries. No deployment, migration, main merge, provider activation, payment, email, or DNS change occurred.

## Revision and hosted schema

- The QA branch started at `814c05e`, one documentation commit ahead of `main` at `93855bb`. The January launch branch at `0272b64` is an ancestor and contains earlier hosted evidence. PR 12 at `5aef11f` changes three application files and stores goals and the workout array in the profile JSON. This QA branch implements private goal and append-only workout rows independently to prevent unrelated or concurrent profile saves from replacing the log. [PR 12](https://github.com/TryumphGym/Tryumph-independent-v2/pull/12)
- Hosted PostgreSQL 17.11 records source migrations 0076 and 0078, with no history entry named 0077. The current eligibility function excludes any trainer-video quota. The live scheduling guard still checks payout eligibility. The public workout catalog has the invoker and barrier flags. The catalog check found zero public tables with RLS disabled. The 0079 workout table was absent. A full schema diff and the deployed Worker SHA remain open. A separate read-only check confirmed the database flags for native program sales, membership sales, community photos and community ads were off, with zero available Spotlight packages.
- The [requirements registry](requirements-registry.json) maps 101 cases. Shipment status requires staging or production evidence across the applicable UI, database, and provider. Related suites are pointers even when they cover only part of a case.

## Repairs

- Replaced the timed client remount with the framework hydration pattern. Browser checks reproduced lost interaction and delayed account/admin state on the original entry.
- Parsed the recovery URL parameter exactly and added an account regression. Corrected the example configuration to describe 90/10 for new hosted program sales separately from frozen historical terms.
- Added private goal and workout persistence. Workout retries reuse their entry ID, and progress dates remain independent from log entries. Owner-only RLS includes ordinary admin denial, with no change to existing profiles or financial rows.
- Resolved advisories in the development dependency tree through locked updates to `cross-spawn`, `ws` and the TypeScript ESLint dependency on `minimatch`. Initial audit reported 12 affected packages including dependent packages. The repaired lockfile audit reported zero known vulnerabilities.

## Verification results

| Check | Result |
| --- | --- |
| Clean install, typecheck, lint, Worker build, migration replay through 0080, dependency audit | 6 passed. Lint reported 74 warnings and no errors. Audit found zero known vulnerabilities. |
| Vitest | 406 passed, 0 failed, 0 skipped across 60 files. PGlite used real local SQL and simulated Supabase platform schemas. |
| Playwright local | 24 passed across desktop Chromium, mobile Chromium, and WebKit. Firefox was omitted on this rerun. The previous attempt failed before navigation because the runtime disallowed writing the process UID map. Browser journeys used synthetic fixtures and intercepted provider traffic. |
| Playwright hosted staging | 10 auth cases discovered, 0 run. Independent staging and sandbox provider configuration are unavailable. |
| Launch acceptance registry | 90 code-only, 11 blocked, 0 missing, 0 staging-pass, 0 production-verified. |

Reproduce with `npm ci`, `npm run typecheck`, `npm test`, `npm run db:check`, `npm run lint`, `npm run build`, `npm audit`, and `npm run test:e2e` after installing the Playwright browsers. The sanitized local browser job retains HTML, failed traces and screenshots for seven days. Machine-local command logs are in `/workspace/qa-evidence/membership`. The opt-in staging command is `npm run test:staging`.

## Remaining launch gates

- The single connected Supabase project is production. Grant access to an existing independent staging Supabase project and paired Cloudflare Worker, or approve creating the needed staging resources. Confirm staging's Worker and database target and keep its queue, bucket, SMTP, webhooks, and provider identities isolated. Supply the read-only Cloudflare deployment ID/commit mapping for production. Keep provider and service-role credentials in the staging secret store.
- Bind Stripe test-mode Connect, webhook and billing portal credentials, LiveKit and recording resources, a private Bunny test library, and the Resend test sender/SMTP and controlled inbox. Choose the specialist photo moderation provider and complete policy approval before enabling that feature. Review the member cancellation, privacy, and commercial policies and approve ad inventory before any monetization gate is enabled. Use the existing environment names in [Configuration](CONFIGURATION.md).
- With staging access, reconcile its catalog, validate backups and Storage restore, seed synthetic roles, and execute the staging suite and unimplemented provider scenarios. The opt-in auth matrix accepts `TRYUMPH_STAGING_ORIGIN`, `TRYUMPH_STAGING_SUPABASE_URL`, `TRYUMPH_ISOLATED_STAGING_CONFIRMED=yes` and a secret `TRYUMPH_QA_ACCOUNTS_JSON` keyed by the case labels in `e2e/staging/roles.staging.ts`, each with `email`, `password` and expected `id`. The matrix covers authentication, role-specific routing, and HQ visibility. Entitlement, credential, restriction and payment behavior need separate sandbox scenarios. Browser traces and screenshots are disabled in this credential-bearing suite.
- Membership checkout and the server-side live allowance are implemented in migration 0080 and await provider acceptance. The allowance applies per member and trainer by the class start date in the America/Chicago calendar month. Scheduled and subscriber lives share the purchased allowance, with a ceiling of 31. Room admission holds a slot, verified attendance finalizes it, and unused holds expire. Existing prices and fee splits remain frozen. Verify Stripe replay and renewal and LiveKit admission in staging before enabling membership sales.
- For release after approval, capture the exact currently deployed Worker version and backup/restore evidence, rehearse the reviewed forward migration on staging, and deploy the exact accepted commit and compatible schema together while gates are off. For rollback, restore the previous compatible Worker version and suspend new sales, uploads, and ads. Retain restrictive access policies and reconciled financial history. Rehearse the forward database repair on staging. [Founder handoff](FOUNDER_HANDOFF.md)

Use the [founder setup checklist](FOUNDER_SETUP_CHECKLIST.md) for the current provider order.
