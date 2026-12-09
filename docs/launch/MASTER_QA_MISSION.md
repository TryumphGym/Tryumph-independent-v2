# Tryumph Gym — launch QA mission

The current scope decision, founder sessions and release gates are in the [January 1 completion plan](JANUARY_1_COMPLETION_PLAN.md).
Target January 1, 2027. Baseline main 93855bbd2837b061037a758d7984d8e5347b3fd4, inspected December 2.
Work on qa/launch-readiness. Do actual engineering and verification, not just planning. No production writes, live money, DNS changes, production deploys, secret exposure, paid resources or main merges without explicit founder approval. Use isolated staging, synthetic data and sandbox providers. Do not assume main is deployed. Preserve existing customer data and historical financial contracts.

## Known branch state
PRs 1,2,3,4,5,6,8,10,11 merged; PR 12 (private goals and separate workout log) remains open. Compare branch heads and PR diffs for subsequent changes. Accountability, three-tier wizard, zero-video hosting, trainer school, navigation and HQ already merged according to PR records; not proof of production deployment. Reconcile hosted schema and deployed commit, including migrations through 0078 on baseline main. Inspect all existing docs, especially docs/launch/FOUNDER_HANDOFF.md, VERIFICATION.md, OPTIONAL_VIDEOS_AND_BADGES.md, and creator-studio docs. This mission supersedes conflicting older product rules below; flag any remaining ambiguities.

## Requirements registry seed
Each ID must get source paths, migration/config dependencies, automated tests, actual evidence and status (missing/code-only/staging-pass/production-verified/blocked). Expand into individual test cases.
- AUTH: signup, confirmation, login/logout, reset email, role isolation, account/profile/photo editing, preferences and secure sessions.
- MEMBER: dashboard, goals, private workout log, discovery by goal/equipment/duration/ability, Pick For Me, history/progress, local-day login streaks (not workout completion), friends, accountability partners/check-ins and privacy.
- TRAINER: directory, verified badge, CPR/AED and applicable credentials, secure review, expiry reminders 60/30/14/7 days, renewals, restrictions on new activity when credentials expire; preserve legitimate prior content/history. Zero approved on-demand videos required for live hosting; payout eligibility remains separate. Achievements display only.
- VOD: free ad-supported approved workouts, Bunny upload/encoding/playback, search/filter/goals, Spotify external links, no recorded commercial music, feedback, water-break timestamps, ads only at those breaks, label no-break workouts ad-free, actual eligible ad revenue 50/50 after transaction fees before hosting; subscriber-only/scheduled release and protected raw media.
- LIVE: $5 drop-in, 50/50 after transaction fees before hosting; scheduled/spontaneous LiveKit classes; reservation free, verified entry redeems token exactly once, reconnect no duplicates, wallet, cancellations/refunds, provider attendance and recordings/import, access and membership entitlements.
- PRIVATE: trainer-defined pricing, availability/timezones, 25% deposit credited to price and 75% only after both eligible parties attend; secure payment confirmation before full access; 90/10 trainer/platform after fees; reschedule deposit transfer once, trainer cancellation/expiry refund or consensual transfer, member cancellation policy review, no double charge, private room authorization.
- COMMUNITY: automatic trainer Trybe, member-created Trybes, unlimited joins, public/private/subscriber posts, member-only comments where required, joined feed, polls, reporting, moderation, photos only after specialist provider clearance, community ads 100% platform, no fake impressions or revenue.
- MESSAGES: accepted-friend messaging, trainer inquiries without friendship, block/mute/report/rate limits, inbox/unread, no broad admin DM access.
- PROGRAMS: free/paid/members-only, structured weeks/days/exercises/variations, PDF/video/mixed builder, progress/timers, edition protection, authorized downloads/media, 90/10 trainer/platform after fees before hosting, analytics, refund/entitlement tests.
- MEMBERSHIPS: optional per-trainer subscription, up to three tiers, configurable price/benefits/exclusive content/programs/lives; 90/10 without lives, 80/20 with lives after fees before hosting, viability price guards and agreed maximum 31 included lives/month (verify exact quota semantics against latest implementation); renewal/cancellation/SCA/failed payment and billing portal; freeze historical contracts.
- STUDIO: YouTube-like navigation, content/live/private/program/membership/Trybe managers, calendar, earnings/payouts, Trainer School and welcome guides, privacy-safe Audience Demand Insights (trending, gaps, my audience, aggregation thresholds, sensitive filtering, dedup), paid Spotlight only after commercial approval, achievements.
- STORE: external affiliate and independent store links 100% trainer; central merchandise and Tryumph-sourced merchandise (future 50/50 net after direct costs) hidden.
- ADMIN: founder-only HQ, verification, video approval, reports/restrictions/appeals/audit, official public/trainer-only/member-only announcements, notifications/preferences/dedup, finances/refunds/disputes/payouts, analytics; HeyCatch-style internal outreach optional separate scope.
- DEFER: nutrition, youth/homeschool, central merchandise and commercial research/data monetization must remain hidden and unauthorized directly.
- OPS: Supabase schema/RLS/storage and backups, Cloudflare deployment/bindings/cron, Stripe Connect/test-mode webhooks, LiveKit rooms/recording, Bunny private CDN, Resend real test inbox, ad provider and moderation gates, privacy/legal policies, mobile/accessibility, monitoring, rollback and performance.

## Execution
1. Compare branches, PR12 and deployed versions. Build machine-readable requirement registry and reconcile actual hosted schema read-only if authorized. Do not blindly merge branches or replay migrations. Mark unknowns honestly.
2. Add Playwright end-to-end tests and fixtures for anonymous, two free members, subscriber, two verified trainers, zero-video trainer, unverified/expired trainer, restricted account and admin. Use staging only, independent browser contexts, desktop/mobile and Chromium/Firefox/WebKit as feasible. Test normal and denied flows, concurrency, retries, reconnects, duplicate/out-of-order webhooks, payment failure, outage, privacy leakage and direct API/media access. Assert actual UI + database + provider state. Fake camera/mic where supported; real sandbox provider events and controlled email inbox; distinguish mocks from real integration evidence.
3. Fix defects on this branch and add regression tests. P0 security/money/auth; P1 essential journeys; P2 secondary functionality; P3 polish. Never weaken assertions or hide failures. Continue on unblocked work.
4. Run npm ci, npm run typecheck, npm test, npm run db:check, npm run lint, npm run build, dependency audit and Playwright. Configure GitHub Actions to retain sanitized reports/traces/screenshots; separate sandbox-dependent checks and avoid paid usage without approval. Do not treat skipped/blocked tests as pass.
5. Produce short founder report with pass/fail/blocked counts, evidence links, fixed defects, remaining blockers, exact founder-only setup steps, deployment/rollback and GO/NO-GO. Keep unsafe/unverified optional features off. Critical gates must pass before release. Do not require manual founder journeys when automation can safely perform them.

## December 2 staging evidence

The deployed QA Worker version `858a97a5-ced3-4bed-a6f8-455dade55af8` serves branch build `9cf8606` and uses Supabase project `nrnivekaxbmkkpvyuwyp`. That database has the 82 source migration files through `0080`. The 10 hosted browser role checks passed against the deployed Worker. The database commerce switch and Worker membership checkout switch are off.

| Scope | Actual observation | Acceptance |
| --- | --- | --- |
| Stripe checkout, signed callbacks, Connect transfers and provider refunds | An empty request to the QA Stripe webhook returned HTTP 503 with “Stripe not configured.” The staging database had no payout-enabled trainers, checkout payments, or membership receipts. | Blocked on sandbox credentials, signed webhook and eligible synthetic Connect account. |
| LiveKit rooms, attendance, permissions and recording | An empty request to the QA LiveKit webhook returned HTTP 503 with “LiveKit not configured.” Staging had zero recording rows. | Blocked on a QA LiveKit project and signed webhook. Recording also needs QA storage, queue and media configuration. |
| $5 group class, deposit and refund state machines | A rollback-only hosted SQL run kept the token through reservation, consumed it once across duplicate attendance calls, and recorded 228 cents to the trainer from 500 cents gross with 44 cents in fees. On a $100 private session it recorded a $25 deposit and $75 balance, prevented early or duplicate balance claims, and queued both refunds when cancellation raced settlement. Checkout and refund-queue counts returned to zero after rollback. | Hosted database checks passed. Provider attendance, charges and refund completion remain open. |
| Membership price, split and limit | Earlier rollback-only hosted SQL exercised three tier publications, the price floor, 90/10 and 80/20 after fees, and the 31st and 32nd live entries. A replay used one slot. | Hosted database checks passed. Subscription billing and room access through real providers remain open. |
| Local regression slice | 119 tests passed across nine suites, including private payments, creator payments, payouts, LiveKit token permissions, recording logic and launch state machines. | Local evidence. Stripe and LiveKit sandbox transactions executed in this run were zero. |

The first hosted refund-queue fixture used 10:00, which the booking function correctly rejected outside its supported slots. The rerun used 12:00 and passed. Production, pricing plans and resources were unchanged.

### December 2 provider checklist (historical)

- [ ] **Stripe sandbox.** Use an existing sandbox and an eligible synthetic Connect trainer. Configure the separate QA platform and Connect destinations in Workbench following the linked checklist. In `tryumph-qa`, store the test-mode API key and the two separate destination signing secrets. Share the sandbox and synthetic Connect account IDs only. Add a sandbox publishable key for the QA build when testing card confirmation and a sandbox portal configuration for testing the portal. Leave `CREATOR_MEMBERSHIPS_ENABLED=false` and the database sales switch off. Real recurring checkout needs a private QA entry point or isolated test deployment before it can be exercised under that constraint. [Stripe event list and binding details](STRIPE_SANDBOX_CHECKLIST.md)
- [ ] **LiveKit QA.** Use the founder-approved existing Tryumph Gym project with a separate QA key and an additional QA webhook destination. Begin with the isolated attendance test. [Shared LiveKit QA setup](LIVEKIT_QA_ATTENDANCE.md)
- [ ] **Recording.** Confirm availability of existing QA-only private R2 storage, bucket-scoped S3 credentials, recording import queue and independent Bunny QA library at no additional cost. If any is unavailable under that constraint, keep recording acceptance blocked. [Recording bindings](CONFIGURATION.md)

Store secrets directly in Cloudflare. The QA operator will run the cases and collect provider events, database effects, and room permissions once each provider is available. The release remains **NO-GO** pending provider settlement, room admission and recording acceptance, plus the existing backup/restore, deployment provenance, controlled email, private media and commercial/legal launch gates. [Founder report](QA_FOUNDER_REPORT.md)

## Payment reliability implementation

Migration `0081` adds service-only delivery leases, reconciliation cursors, provider-state tracking, refund-operation recovery and an earnings summary. The matching Worker adds a separate Connect destination, uses Stripe SDK `23.2.0` with `2026-11-18.endive`, and validates key mode and webhook event sources. Revenue split and attendance settlement rules continue through the existing SQL ledgers.

Local regression coverage uses signed synthetic Endive snapshots, mocked Stripe responses, and an isolated Postgres migration replay. It covers duplicate delivery leases, failed-handler retries, out-of-order payout updates, interrupted refunds and transfers, late refund failure, cursor recovery after a provider error, and separation of Stripe transfers from bank payouts. Pending refunds do not count toward confirmed refund totals. The dependency audit reported zero vulnerabilities.

| Check | Local result |
| --- | --- |
| Full regression suite | 418 passed across 62 files, including three membership tiers, the 31-live cap, price floors, existing revenue splits, and attendance-based billing. |
| Browser suite | 32 passed across desktop and mobile Chromium, Firefox, and WebKit. Initial Firefox and WebKit runs hit local browser launch errors. Both projects passed after repairing temporary browser dependencies and starting them with local-only settings. |
| Webhook routes | Unconfigured local POSTs returned HTTP 503 from both handlers, with distinct platform and Connect responses. Signature verification used synthetic payloads. |
| Build and migrations | Clean dependency install, typecheck, Worker build and isolated replay of all ordered migrations passed. Lint reported 0 errors and 74 warnings. |

Unmatched transfers and external reversal discrepancies pause outgoing funds for the affected destination until the ledger is reviewed. Recovery revisits known transfer IDs and starts event replay within Stripe’s recent-event retention window. Older unlinked provider objects and a closed membership Checkout with a still-linked subscription require review. Confirm the QA Worker’s scheduled reconciliation progresses within its configured limits using sandbox data.

### December 3 hosted Stripe sandbox evidence

Migration `0081` is installed on Tryumph-QA and Worker version `fe5af312-e01d-4827-9494-116ce34bfa84` serves QA commit `7a0fec5`. Stripe runs in test mode. Membership checkout, the scheduled Stripe sweep and automatic transfers are disabled.

| Check | Hosted result |
| --- | --- |
| Platform signed delivery and resend | `payment_intent.succeeded` completed exactly once at 13:16:29 UTC. Stripe returned HTTP 200 for both deliveries. |
| Connect signed delivery | `account.updated` event `evt_1Uia3fLq044WKw1xBcu1b1QV` completed at 13:28:24.297 UTC. Stripe reported HTTP 200 using snapshot API `2026-08-26.dahlia`. The QA journal showed 24 completed events and no pending events at the pre-onboarding check. |
| Finance isolation | QA had zero trainer earnings, private booking payments, checkout payment state entries and membership receipts after the signed delivery checks. |
| Fresh Express onboarding | With sandbox-only Accounts v1 support enabled, a never-attempted synthetic trainer created an Express account through QA Trainer Studio and received a Stripe-hosted onboarding page (HTTP 200). A previously attempted fixture still returned the Accounts v1 error. The new account was linked to the trainer, and Stripe's restricted status synchronized to QA with payouts disabled. The founder then completed Stripe-hosted onboarding with sandbox test data and returned to QA Trainer Studio. At 13:58:22.700 UTC on December 3, the linked account reconciled to `ready` and the trainer row recorded `payouts_enabled=true`. This code path requires Stripe to report active transfers and payouts enabled. The event journal had 37 completed deliveries and zero pending, with two completions near this account observation. The journal does not store an event-to-account mapping. No trainer earnings, private booking payments, checkout payments, membership receipts, or transfer/payout/refund provider rows were created. |

The signed Connect delivery verifies the existing Dahlia destination. Hosted missed-event replay, connected transfers, bank payout tracking, LiveKit attendance-triggered payments and hosted recording remain open. [Consolidated Stripe sandbox checklist](STRIPE_SANDBOX_CHECKLIST.md)

### Production Stripe compatibility requirement

The sandbox-only Stripe setting does not establish that the production Stripe platform accepts the current Accounts v1 Express account creation and Account Link calls. Before enabling new trainer onboarding in production, obtain Stripe confirmation of live-mode compatibility for the existing integration or approve an Accounts v2 implementation and verify it in QA. Keep production unchanged until launch approval.

Stripe sandbox acceptance still needs hosted private-balance browser confirmation, a sandbox Billing Portal configuration, a controlled recurring-checkout path, and hosted tests for settlement, refunds, disputes, transfers, payouts and missed-event replay.

### QA browser publishable key

Worker version `376225ea-3950-413f-8f69-a61cc656796c` was built from `bb85a95` with the supplied test publishable key. The hosted JavaScript asset matched the build output byte for byte. Stripe accepted the key on a read-only probe and reported that the intentionally nonexistent PaymentIntent was missing. Exact sandbox parity with the Worker secret still requires using the browser key against an intent created by the QA backend.

Stripe reliability and private payments tests passed 16 of 16. The linked synthetic trainer had no private-coaching offer. Automatic approval review rejected adding one to the existing QA profile during the publishable-key test, so no profile changes or sandbox payments were made. Hosted private-balance confirmation also requires verified LiveKit attendance. Membership checkout, automatic transfers and scheduled Stripe recovery remain gated as before.

### QA browser key pairing verified

The founder authorized one temporary $20 private-coaching offer on the existing linked synthetic QA trainer. A synthetic member opened the $5 unpaid deposit Checkout through the normal QA booking UI. Stripe returned HTTP 200 for a `cs_test_` session, and the publishable key in the backend-created Checkout matched the deployed QA browser key exactly. No card or payment was submitted.

The full profile and offer fingerprints matched the baseline after restoration. QA had zero checkout payments, private payments, trainer earnings, membership receipts, or transfer/refund/payout provider rows. The unpaid session was left to expire normally. Hosted card confirmation still requires separate payment approval and signed LiveKit attendance for the private balance flow.

### December 3 LiveKit hosted attendance attempt

The founder added the QA credentials and destination to the existing project. Cloudflare settings confirmed attendance-only mode, test-mode Stripe and disabled membership checkout, automatic transfers and scheduled Stripe recovery. The deployed webhook rejected unsigned delivery with HTTP 401. Both existing synthetic accounts established signaling with the shared project. The automated runner failed to establish WebRTC even on relay, so signed attendance remains unverified and the service-only attendance ledger stayed empty. QA payment, earnings, recording and financial provider tables remained empty. [Shared LiveKit QA setup](LIVEKIT_QA_ATTENDANCE.md)

### December 3 verified hosted LiveKit attendance

The founder joined the fixed QA room as synthetic trainer B. Camera and microphone controls were disabled. The QA attendance journal recorded exactly one row for that trainer at 17:11:39.964 UTC. Only the signed webhook path writes this row, and it checks current LiveKit presence before writing. A separate hosted attempt by synthetic member B was denied before connecting to LiveKit. A later browser test verified a second distinct signed arrival. Simultaneous presence and reconnect still need evidence.

The post-join check found zero checkout payments, private payments, trainer earnings, recordings, or transfer/refund/payout provider rows. The 24 focused LiveKit, Stripe, private payment and recording tests passed. The attendance-only deployment remains in place. A future attendance-triggered card confirmation still requires approval for a synthetic payment and a QA path with payment integration enabled.

## December 3 Stage 1 evidence

The [Stage 1 QA candidate and configuration queue](STAGE_1_QA_CANDIDATE.md) records the pushed code SHA, local build, hosted private PDF storage checks, and pending application delivery and scan gates. Hosted financial scenarios, payment-room activation and deployment remain subject to separate approval.

## December 4 autonomous sprint

See the [sprint report](AUTONOMOUS_SPRINT_REPORT.md) for the current QA-only candidate, fixes, blocked cases and founder approval queue. The [requirements registry](requirements-registry.json) separates staging acceptance from local and partial evidence. [Production release runbook](PRODUCTION_RELEASE_RUNBOOK.md) · [PDF quarantine runbook](PDF_QUARANTINE_RUNBOOK.md)

## Expanded product and community acceptance

The [expanded founder specification](MASTER_PRODUCT_REQUIREMENTS.md), [founder decision record](FOUNDER_DECISIONS.md) and [expanded sprint status](EXPANDED_SPRINT_STATUS.md) supplement the existing registry and plans. The community workstream has separate local, hosted and open acceptance evidence. The full release remains NO-GO.

The [founder feature tracker](FEATURE_COMPLETION_TRACKER.md) inventories original product requirements. Maintainers update `feature-evidence.json` and regenerate it with `python3 scripts/build-feature-tracker.py`. Its percentages count requirement evidence and remain lower bounds during the initial audit. [Exact QA rollout and hosted evidence](QA_INTEGRATED_CANDIDATE.md)

QA currently serves `240f222` with migrations through `0111`. Earlier gate-off member and privacy rollouts have hosted acceptance for the recorded goals, private journal and coaching cases. The reconciliation tracker now separates implementation, testing and production readiness. The unaudited rows remain unassessed. The gate-off QA rollout verified private fitness export, coaching consent and revocation, Trybe ownership transfer, delegated pinning and authorization boundaries. The isolated Stripe Accounts v2 journal remains idle. Broader product acceptance and separately authorized provider scenarios remain open. [Exact candidate and evidence](QA_INTEGRATED_CANDIDATE.md#gate-off-reconciliation-candidate) · [Batched acceptance](FOUNDER_SETUP_CHECKLIST.md#acceptance-batches)

## Completion sprint verification

The three workstreams added atomic multi-Trybe publication, independently reviewed workout guidance edits and storefront affiliate disclosures, and an inert QA Stripe Accounts v2 webhook. The completion candidate also includes confirmed deletion intake and account-scoped program library rendering. Final deletion fulfillment, scheduled Trybe publishing, classroom text chat and additional notification controls remain open. Existing provider workflows and spending remain under separate approval. [Pinned QA candidate](QA_INTEGRATED_CANDIDATE.md#completion-sprint-gate-off-candidate) · [Requirement evidence](FEATURE_COMPLETION_TRACKER.md)

## Hosted completion and next local increment

Hosted QA serves `240f222` with migrations through `0111`. The approved acceptance recorded synthetic browser, database, role isolation, publication, account-deletion intake, guidance review and disclosure evidence. The exact fixtures were removed. All previously locked gates remain in place. [Hosted batch](QA_INTEGRATED_CANDIDATE.md#hosted-completion-rollout-evidence)

The next pinned application includes the stored notification preference fix, scheduled Trybe publication, quiet hours, inactive classroom chat, and optional private inbox summaries and encouragement. Its successor work adds personal workout history details, owner-only edits and deletion, and export coverage under migration `0110`. The successor is outside the current rollout packet. Final deletion fulfillment and independently bounded provider testing remain open. [Consolidated candidate](QA_INTEGRATED_CANDIDATE.md#consolidated-classroom-and-member-notifications-candidate) · [Retention decisions](ACCOUNT_DELETION_FULFILLMENT.md)

The [hosted workout and reminder rollout](QA_INTEGRATED_CANDIDATE.md#hosted-workout-and-reminder-rollout) passed the gate-off acceptance batch. Real push and provider activation remain separate.

## Trainer capture privacy and discovery follow-up

The local recording start path now uses authorized trainer-participant capture and rejects mismatched or composite recording reuse. Gate-off QA coverage remains separate from an approved hosted provider track-exclusion test. The same code candidate contains Programs filter reset and catalog retry, plus accessible and guarded Trybe reactions. The next ledger still ends at `0111`. [Pinned candidate](QA_INTEGRATED_CANDIDATE.md#trainer-only-recording-and-discovery-candidate) · [Deletion policy decisions](EXTERNAL_REVIEW_PACKET.md#account-deletion-disposition)

### December 6 recording and discovery QA evidence

QA serves `8962bbf` on Worker version `39888267-0a3e-4fea-9c53-c404fdde01d9` through migration `0111`. Desktop and mobile passed Programs catalog and library isolation, Trybe reactions and outsider denial, and the recording action's gate-off refusal. Exact test fixtures were cleaned up. Actual provider recording remains unverified. [Hosted evidence](QA_INTEGRATED_CANDIDATE.md#trainer-only-recording-and-discovery-candidate)

### December 6 Trybe, trainer review and deletion review QA rollout

The approved gate-off Worker serves commit `1458e6c` at version `9cfdd7dd-819d-43d8-af7a-08b80525fe68`. QA migrations `0112` through `0114` applied in order. The locked runtime configuration and independent PDF reviewer rule match preflight. [QA packet and evidence](QA_INTEGRATED_CANDIDATE.md#trybe-profiles-verified-reviews-and-deletion-case-review-candidate)

### Dashboard suggestions QA acceptance

QA Worker `67480059-ba04-429f-a08b-d5e5ea3ff67c` serves approved application commit `3e2a63b` with no migration changes. Desktop and mobile passed private goal matching, paid/private catalog exclusion, controlled error recovery and account switching. Exact synthetic catalog fixtures were removed. [QA evidence](QA_INTEGRATED_CANDIDATE.md#member-dashboard-program-suggestions-follow-up)

### Consolidated launch-readiness candidate

The gate-off QA candidate combines workout discovery recovery, trainer report account isolation, typed community references, reviewed education infrastructure, and limited workout and storefront analytics. Build, dry run, migration replay, TypeScript, local browser acceptance and 616 automated tests passed. Existing QA stays on `3e2a63b` through `0114` pending approval. [Exact rollout packet](QA_INTEGRATED_CANDIDATE.md#consolidated-community-references-education-and-trainer-analytics)

### December 7 discovery and workout totals rollout

QA serves `aeacb86` at Worker version `4f533335-029a-475c-8f2b-4278312e73d5` through migration `0121`. Desktop and mobile verified live date filters, reduced motion and workout totals refresh. Exact synthetic artifacts and the prior hosted attachment and education fixtures were cleaned. [Rollout and test evidence](QA_INTEGRATED_CANDIDATE.md#consolidated-live-discovery-body-area-filters-and-private-workout-totals)

### Trainer attendance and booking analytics follow-up

Migration `0122` and the Trainer Studio attendance and bookings report are local follow-up work. The report deduplicates live access across payment and membership paths, counts verified attendance, and suppresses repeat-attendance cohorts below ten. The reporting query is limited to the signed-in trainer. Private booking status totals and verified deliveries are shown separately. All 621 automated tests across 124 files passed, along with TypeScript and ordered migration replay. Hosted acceptance requires a subsequent pinned rollout. Withdrawn reservations and historical reschedules remain reporting gaps. [Requirement evidence](FEATURE_COMPLETION_TRACKER.md)

### Consolidated Trybe, member biography, and trainer reporting follow-up

Candidate application `15367b8` includes migrations `0122`–`0126`. Owner-led Trybe announcements, friend-only optional biographies, aggregate poll participation and the authenticated in-program PDF viewer advance four requirements to implementation green. Signed-in trainer profile visits are approximate and move from missing to partial. Hosted and production statuses remain separate. The retained QA environment still serves `aeacb86` through `0121`. [Consolidated packet](QA_INTEGRATED_CANDIDATE.md#consolidated-trybe-member-biography-and-trainer-reporting-candidate) · [Requirement evidence](FEATURE_COMPLETION_TRACKER.md)

The approved gate-off application `15367b8` is hosted on Worker version `12f2d133-81d1-4e40-be47-556b2c8dc101` through migration `0126`. Hosted acceptance and fixture cleanup are recorded in the rollout packet. [QA evidence](QA_INTEGRATED_CANDIDATE.md#consolidated-trybe-member-biography-and-trainer-reporting-candidate)

### Live-class water-break sponsorships

The existing direct sponsor inventory and on-demand settlement were retained. Migrations 0189–0192 add timed trainer-controlled breaks, live placement configuration, pseudonymous delivery deduplication and role-scoped reports. The browser keeps the live stage, audio and classroom chat mounted. Subscriber classes, subscription admission, private coaching and attendance-only QA rooms do not serve sponsorships. Delivery metrics are first-party browser signals and carry no financial value.

Local review covers a gate-off candidate only. Neither `LIVE_CLASS_WATER_BREAKS_ENABLED` nor `LIVE_CLASS_WATER_BREAK_ADS_ENABLED` is enabled. No production or hosted QA changes are included. A separate hosted approval must identify the isolated group class configuration and a synthetic creative. Run trainer resume, provider reconnect and class admission cases before considering sponsor delivery approval.

The 50/50 split after applicable transaction fees and before hosting costs is editable as a draft. Approval of the commercial terms, source of verified proceeds and fee allocation, sponsor creative hosting controls, and data retention policy remain open. Founder HQ does not recognize revenue from impression counts. There is no new financial settlement path.

Focused local evidence includes 22 browser-component and server authorization tests, 18 PostgreSQL and LiveKit token tests, and the pre-booking disclosure on desktop and mobile Chromium. The delivery fixture exercised duplicate requests, a second participant, inventory limits, daily caps, creative revocation, subscriber classroom and subscriber admission exclusions, and early resume. The existing admission rows stayed unchanged and the trainer earnings ledger stayed empty.

The consolidated local regression run passed 900 tests across 223 files. That run started before the later provider-free sponsor viewability and subscriber admission follow-ups, which passed their focused reruns. TypeScript, lint with no errors, ordered migration replay through 0192, a local production build, and a Wrangler dry run also passed. Hosted acceptance and release readiness remain separate in the requirement tracker.
