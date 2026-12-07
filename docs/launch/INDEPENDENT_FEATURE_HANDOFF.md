# Independent feature completion — integration handoff

This document is an implementation map, **not a launch approval or an updated GREEN count**. The independent branch is `chatgpt/feature-completion`; integration target is `qa/launch-readiness`. At the time of writing, comparison reports 74 code commits ahead and 0 behind, base 993bc41a884c72eeb8e52893483aa7ee80cad923. This document adds one documentation commit. All implementation evidence here is committed source, not test execution.

## Candidate requirement mapping

| Tracker requirement IDs | Candidate implementation | Remaining acceptance / limitations |
| --- | --- | --- |
| F03-ab132be9a6, F14-eb7d183f1a | 0141, TrainerWorkoutEditor, videos.functions, creator.functions, workout-registration.server | Default-off free registration per workout, app issuance check, active authenticated account, anonymous rejection. Verify owner-only edits and re-review; all signing paths, raw CDN/segment denial, expiry and error UI. Existing signed grants remain valid until expiry. No provider changes. |
| F04-2c6258ab1b, F06-018ed282fa, F08-0c3eb08ab0, F09-6ee18b42fb | 0134, Trybes generic achievement posts and private-message draft | Member-controlled generic celebration; no automatic metric details; no photo attachments. Not yet a persistent earned-award reference or independent per-audience consent/revocation system. |
| F09-6a58008448 | 0134, Trybes Challenge post | Authorized members-only challenge text; participation and completion tracking not implemented. |
| F10-b58a0d7c4b | 0138, NotificationPreferences | Opt-in weekly in-app reminder, mutual partner, quiet hours, deduplication; verify actual maintenance caller and cancellation behavior. No external delivery enabled. |
| F10-de9feaea8b, F10-c9c11d63c0, F10-61a78304b3, F10-f95dac581e, F10-80dd337be4, F10-4c20da67bc, F10-a217151b90 | 0133, MemberMatchingPreferences | Six voluntary private fields, removal and authorization; no automated matching or public candidate discovery. Review age/gender vocabulary and verify isolation. |
| F11-fdcad42dda | 0137, MemberFitnessCalendar | Suggested program days anchored to enrollment, current entitlement, saved step completion. Review schedule/date semantics and fixtures, verify revocation; not appointments. |
| F08-4489bcba38, F08-8ab28f7b84, F08-9f2c2a7e44 | 0139, MemberPlatformActivity | Private source-specific derived totals, deduplicated live entries, delivery and program progress. Viewing checkpoints are not proof of exercise; latest program progress date is not immutable completion timestamp. No new billing/attendance events. Persistent activity journal and export integration remain open. |
| F12-46df8b2989 | Trybes message composer, canonicalMessageContentLink, TrybeMessageBody | Four internal reference types plus existing Trybe links. Existing message rules and destination authorization still apply; test allowed/blocked and unavailable destination paths. No private previews. |
| F13-923213ea03, F13-fd65619381, F13-108b43129f, F13-51073cb158, F13-63580bd59a, F13-e9e05b9eaa, F13-e5bcde3313, F13-0d80934358, F13-8981a40104 | DiscoveryFilters, ProgramCatalog, trainers.index, TrybeGroups | Responsive discovery controls, individual removal, sorting, reset/retry, member Trybe pagination. Complete cross-route acceptance, keyboard and mobile checks. |
| F13-06ea17a898, F13-553e1e093f | TrainerDiscoveryFilter, live, on-demand, ProgramCatalog, TrainerPublicWorkouts | Server filters before limits and public trainer workout section. Verify catalog eligibility and consistent reset. |
| F14-3a52652f4f, F14-e200eb3ac4 | 0140, MemberWorkoutPlaybackProgress, OnDemandPlayer, PickForMe | Explicit private save/resume/restart, self-reported completion and clear. Standalone and picker paths; verify account switches, current entitlement, native and iframe seeks, duration and ad break rules. No automatic completion assertion or auto-save; other eligible paths require acceptance. |
| F15-dc3e876e68 | eligibleWaterBreakCount, catalog and player labels | Invalid legacy markers are labeled ad-free; provider attribution and receipt verification remain gated. |
| F25-4794008044 | 0135, CreatorSessionSummary | Distinct delivered private clients, suppression below 10; not verified paid repeat clients, historical reschedules need review. |
| F26-44a1f2de54 | 0136, FounderHQ | Current-role trainer visit cohort, not verified-trainer lifecycle or monetization retention. |

The table maps 36 distinct tracker IDs to candidate changes or partial work. It does not establish 36 completed features; several tracker items overlap. Additional reliability fixes include synchronous mutation locks, retry fingerprints, zero-distance handling, deletion confirmation, profile navigation, and regression fixtures.

## Integration order

1. Compare latest branches; reconcile all numbered migrations (0133–0144 on this branch), including any parallel work and generated types. Do not overwrite the QA branch or blindly re-number files.
2. Use the repository's isolated database replay and regenerate types from ordered migrations; inspect account deletion/export handling for the new private playback and preference tables. Check SQL functions, privileges and all fixtures.
3. Run typecheck, unit tests, migration replay, lint and build; fix actual failures before crediting any tracker row. Run browser tests for public browsing, two-account isolation, role transitions and protected access. No test command has been executed on this branch by ChatGPT.
4. Review registration raw storage/CDN and alternative signer matrix and existing token TTLs; do not activate media providers or commercial features without separate founder approval.
5. Update the official tracker only with verified evidence and retain partial status where the original requirement remains incomplete. Keep deployment, billing, payments, recording, push and other restricted gates untouched until separately approved.

## Known blockers

GitHub source commits are available, but this chat runtime has no working repository clone (GitHub DNS resolution failed). No isolated dependency installation or CI run was performed. The added tests and types are provisional; build, migration replay and hosted browser checks are outstanding. No production or QA database mutation, provider activation, deployment, merge, or spending was performed.


## Batch 2 — support, demand, education and scheduling

25 additional distinct tracker IDs have candidate implementation changes (61 mapped in total, not 61 verified completions).

| Tracker requirement IDs | Candidate change | Remaining acceptance |
| --- | --- | --- |
| F30-0c95c7ece1, F30-ed5d4f2eaf, F30-8d755e5bcb, F30-0c0ffe8e9d, F30-c7a0844287 | Contact schema and contact form now include billing, technical, trainer, account access and content categories | Verify actual routing and approved hosted delivery; account-access requests can be submitted signed out. |
| F30-cdeef53c76, F30-22e58e92bd, F26-6e7e1c48c6, F26-2b66ffd9f2, F30-4a86c9528f | 0142, categorized contact claim and FounderHQ support delivery dashboard | Shows delivery failures/pending leases and priority safety/payment delivery issues; not a full case management queue. Existing idempotency/rate limits preserved. Confirm no real email in isolated tests; controlled provider acceptance separately approved. |
| F25-8ddfff745b, F25-5f0d2bb80e, F25-da26af203b, F25-5ad8c1b6d8, F25-3db6dba6dc | 0143, CreatorBusiness demand report | Separates zero catalog supply, low supply and repeated zero supply on distinct days; existing cohort thresholds maintained. Not observed page impressions or conversion. |
| F26-73faa50458, F26-e012891f93, F26-64af34c9a6 | 0143 founder demand snapshot and FounderHQ | Owner-only complete-day aggregate with minimum cohort sizes; verify suppression and no raw search/identity disclosure. HQ remains incomplete. |
| F22-c8909b77ca, F22-e2a530e251, F22-1e2ea6d9b7, F22-a5586f07fb | Four practical TrainerWelcomeGuides lessons and regression fixture | Review content and correct membership split wording (90/10 without included lives, 80/20 with included lives), verify navigation and search. |
| F22-9800a289c1, F22-2ee817900e, F22-a0d1a9e94f | 0144, CreatorContentSchedule, Studio dashboard | Read-only owner-scoped month view for live classes, early public workout releases and scheduled Trybe posts; no new scheduling action or program release scheduling. Verify all three sources, cancelled/pending states, account changes, date bounds, timezones and existing management links. |

Additional regression fixtures: founder-operational-insights, creator-content-schedule, contact delivery category and trainer welcome guides. These tests have not been executed. Contact form changed-payload retry IDs and synchronous submission guard require browser verification. Category counts are delivery metadata, not actual open support cases. No delivery retries, publishing or paid operations initiated by the new dashboards.


## New founder-approved scope — Programs discovery directory

Audit found the existing /programs route and ProgramCatalog with embedded private library, title search, partial filters, pagination and trainer builder metadata. Extended those components rather than creating a new catalog. Migration 0145 adds curated server-side search, filters and ranking; preserves current public view eligibility across older consumers; adds validated optional reviewed PDF daily minutes. Existing payment and PDF delivery gates, account isolation, private media access and compensation code are unchanged. The master specification, evidence file and tracker add ten distinct requirement rows, increasing the original 799 baseline to 809. All ten are marked partial pending isolated replay, type generation, regression execution and hosted acceptance. Prior independent 61 candidate mappings remain unverified; do not credit them automatically. Run the tracker generator with --check and reconcile against any concurrent QA scope changes.

New rows:
- F19-37ce7876b6
- F19-790b86cfb7
- F19-15b7278f96
- F19-fe8fb3612f
- F19-eee0c93ff2
- F19-5917a46517
- F19-589016b4ac
- F19-b8d0c414d8
- F19-fce0f7eb6b
- F19-1cd8ad3964

Regression additions: ProgramCatalog UI tests, workout-programs SQL filters/eligibility/guest tests and Creator Studio PDF/mixed listing tests. Daily time is derived from the longest scheduled training day or reviewed PDF-only estimate. Popularity uses thresholded distinct active-state and subscription enrollments, not sales. Explicit recommendation choices are not sent to the demand analytics endpoint. No actual test execution, hosted migration, checkout, media delivery, or production changes performed.


## Batch 3 — partner discovery and reservation privacy; integration repairs

Six additional existing tracker requirements have candidate changes (67 original-scope candidates in total, plus the 10 separately tracked new Program directory requirements). No status colors advanced. Migrations 0146–0147 add a member-owned per-reservation privacy veto and opt-in member directory. The veto applies to existing partner calendar/reservation projections; it cannot grant access alone. The voluntary directory shows display name and an explicitly shared allowlisted general interest, never private matching preferences, sensitive fitness goals or demographic fields. Existing friend-request acceptance remains required; there is no automatic partnership or private activity disclosure. Matching preferences now have an explicit owner parameter, including the private fitness-goal answer. Registration preference is wired into the Studio workout focus editor. Program calendar refresh is explicit instead of adding another five-second poll. All changes are source-only and regression execution remains outstanding.

- F10-0082c28a64: Trybes voluntary directory with explicit join, search, interest selection, friend request and withdrawal
- F10-09508af101: Voluntary directory exposes display name and one explicitly shared general interest; matching answers remain private
- F10-ae757dfed6: Voluntary directory does not read private goals, demographics, health information or location
- F11-aad75546d0: Member calendar per-reservation private checkbox overrides account-wide sharing
- F11-df884281f1: Calendar privacy can be changed after booking without modifying the reservation
- F11-e34c070acb: Manual-plan scope retained; live reservation veto added

Integration: check migration signatures/types for 0133, 0141, 0146–0147 and regenerate; verify account-switch races, reservation veto, partner block/withdrawal, no financial or attendance mutations, and all new owner-only RPCs. Full demographic matching is not implemented. Explicit friends/Trybe reservation audience controls remain outstanding. Re-run generated tracker consistency check and tests before advancing colors.


## Batch 4 — private plan reminders, notification isolation and revocable partner goal summaries

Four additional existing tracker IDs have candidate changes: 71 original-scope candidates in total plus 10 founder-approved Programs expansion requirements. These are candidate mappings, not completed or tested requirements; no status colors advanced. Migration 0148 adds opt-in private inbox reminders (15/30/60 minutes), quiet-hours suppression, deduplication by plan and scheduled start, and deletion cascade. It uses the existing optional-notice maintenance entry point. Actual maintenance timing, cancellation races and provider delivery remain unverified. Migration 0149 stores separately authored summaries for a selected mutual partner and checks current eligibility on each read. Relationship/block revocation preserves existing manual-plan and invitation withdrawal logic. No private goal is automatically copied or publicly visible. The notification center now binds queries and writes to account identity, filters unread notices and supports pagination; notification preference edits are serialized and reset by account.

- F10-d73a8dd7c2: Separate, explicitly authored goal summary for one mutual partner with update and withdrawal
- F11-49e5d9e534: Private per-plan in-app reminder, off by default, selectable 15/30/60 minutes
- F12-3b6f70590a: Account-scoped inbox with unread filter, pagination and refresh; serialized preferences
- F30-13f3284cd3: Private coaching and calendar controls retained; explicit partner goal summaries can be withdrawn

Run full migration replay, generated types, tracker generator checks, calendar, invitation, optional-notice, inbox and preference tests before integration. New tests are authored, not executed. No deployments, production or QA mutations, provider changes, spending or restricted-gate activation performed.


## Batch 5 — expanded personal fitness export and replay repairs

One additional original-scope requirement (F30-35247673e7 personal data access) has candidate changes, bringing the mapping to 72 existing plus 10 new Programs requirements. 0150 adds owner-only export extensions for private matching answers, volunteer interest, calendar plans/reminders, playback position, own goal summaries, reservation privacy vetoes and notification settings. No incoming partner summaries or partner identifiers are exported in these extensions. Existing private goal/workout/progress export retains its invoker RLS boundary. Format version advances to 2. This is not a comprehensive account archive. Account-switch and duplicate download guards updated. Corrected 0133 function grants to match the new explicit-owner signature (the previous no-argument grants would fail migration replay). 0137 program calendar now binds requests to the expected owner and has entitlement-expiry regression coverage. Tests and generated type reconciliation still outstanding; check any existing format-version assertions. No status colors advanced. No hosted database changes, production, spending or gate activation.


## Batch 6 — Programs public search hardening

Migration 0145 now rejects explicit NULL values in all required filter arguments and rejects NULL elements inside goal arrays; the optional trainer ID remains nullable. This prevents callers from bypassing filter validation or using NULL pagination. ProgramCatalog now suppresses requests and demand logging for the previous debounced search while the new input is pending, and disables pagination until the new query is ready. Added database and UI regression cases. No additional tracker rows claimed; all ten Programs expansion requirements still require actual migration replay, typecheck, tests and hosted acceptance. No production or QA database mutation, deployment, restricted gate activation or spending.


## Batch 7 — partner discovery consent and private export hardening

The voluntary partner directory now cancels outstanding profile and candidate queries before applying confirmed consent changes, hides candidate rows during refresh, disables search and pagination while a mutation is pending, and refuses requests from stale candidate data. The profile read RPC in migration 0147 also requires a current member role, while withdrawal remains allowed after role changes. Added isolated SQL regression cases for stale role listings, withdrawal and invalid search/pagination. Private fitness export stops before account lookup if its request was cancelled; UI regression coverage exercises duplicate download attempts, account switching, abort signals and prevention of stale-account downloads. These are source changes and authored tests, not verified hosted acceptance. No additional requirement rows or status colors advanced. No deployments, QA/production database mutations, restricted gate changes or spending.


## Batch 8 — member reporting and notification navigation safety

F12-92ae3b78fd (user reporting) now has additional candidate implementation, bringing the handoff mapping to 73 original-scope requirements plus 10 new Programs requirements; this is not verified completion. Existing report entry points now include public community suggestions, incoming friend requests and opted-in partner candidates. Report drafts are keyed by account and target; submission binds to the verified initiating account, synchronously guards repeated clicks, and ignores late responses after unmount. Added three report UI regression cases. Notification links reject control characters, whitespace, backslashes and external destinations; added seven UI regression cases. Ten standalone Node assertions of the URL validation logic passed in this chat runtime; these are not repository Vitest execution. Full tests, typecheck, migration replay, lint and hosted acceptance remain blocked by unavailable repository checkout and dependencies. Existing validate-pr workflow triggers only for PRs to main; no production-targeted PR or paid runner was started. No database mutation, deployments, gate changes or spending. Tracker status colors remain unchanged.


## Batch 9 — account-bound activity summaries, playback resilience and calendar navigation

Migration 0139, its client and provisional database types now require the explicit expected member UUID when requesting private platform activity totals. SQL regression cases reject cross-account and null owner arguments. Playback controls remount by account and video, reject non-finite player metadata, and allow clearing private saved progress without reading a failed or unavailable player. New UI tests cover both behaviors. Upcoming authorized live entries in the personal calendar now link directly to the existing class-specific route; this does not reserve a spot, deduct tokens, or bypass normal entitlement and eligibility checks. UI regression checks verify direct destinations and no booking actions. These changes reinforce already mapped requirements (including F11-fa0e520c46) and do not advance tracker counts. GitHub checkout was retried in the current runtime and failed DNS resolution; full repository checks and hosted acceptance have not run. No deployment, hosted database mutation, gate activation, payment, recording or additional spending.


## Batch 10 — account-bound workout invitations and deletion receipts

Migration 0151 adds five authenticated, security-invoker entry points that validate the expected account against auth.uid() before delegating to the existing invitation and deletion receipt functions. Older RPC signatures remain available for existing clients. The member invitation UI now remounts by account, serializes submissions, and verifies selected partners and workouts are in the current results. Deletion receipt UI remounts by account, uses an owner-bound lookup, discards unused cache, and guards repeated submissions. Added SQL authorization and no-side-effect fixtures, updated invitation UI tests and provisional database types. These changes strengthen existing requirements F10-437672c595, F30-74fd8cccf3, and F30-fd0d348010 but do not establish additional completed requirements. Account deletion fulfillment, retention and privileged cleanup are still outstanding; this only protects request intake and status. Full migration replay, type generation, test execution and hosted QA remain unverified. No deployment, production or QA database mutation, paid operations, restricted gate changes or spending.


## Batch 11 — trainer profile workout and live discovery

Expanded public trainer workout listings from a capped 100-row fetch to stable, 12-item pagination with one lookahead item, trainer-specific query keys, reset on profile change, retry and empty-page recovery. Retains the approved/public catalog predicates and routes playback through normal access checks. Added UI regression fixtures for pagination, trainer switching, and retries. Trainer live schedule now renders loading/error/empty states, aborts obsolete requests, offers retry, and links scheduled classes to the existing class-specific discovery route. It explicitly distinguishes listings from reservations; actual capacity and entitlements remain controlled by the live page. This strengthens F13-553e1e093f and provides additional candidate coverage of F13-3f6badfa3d (availability information; not private appointment availability). Full repository execution and hosted acceptance remain unverified; no new tracker greens. No deployment, hosted database change, gate activation, payment or spending performed.


## Batch 12 — live class discovery and isolated CI

Migration 0152 exposes an invoker-secured, read-only search over the existing discoverable_lives view. It applies literal title/trainer/category search, optional day, trainer, focus, maximum duration and scheduled/live status filters before stable 24-item pagination, excludes ended and elapsed classes, and validates query bounds. The live page now uses the RPC with debouncing, request cancellation, distinct empty/error/loading states, filter reset and pagination. Existing eligibility, subscriber and booking checks remain. Status filters describe scheduled/live state, not seat capacity; capacity enforcement remains an open requirement. Added SQL fixtures covering guest search beyond the old limit, duration/date/status and malformed filters without creating admissions.

Two additional candidate requirements: F13-e180cf0d87 (live availability/status, partial; no seat availability assertion) and F13-c322ccc59c (schedule/duration filters). The total candidate mapping is 86 (including ten new Programs rows), not verified GREEN. No tracker status advanced.

The public repository was confirmed through GitHub metadata. Added a branch-only, standard Linux runner workflow .github/workflows/independent-validation.yml to run npm ci, local PGlite replay, typecheck, unit/regression tests and lint. It has read-only repository access, no provider secrets or deployment, no hosted database, no artifact uploads, and skips if the repo becomes private. Local checkout still fails DNS. Workflow registration succeeded; actual run and results must be confirmed through GitHub Actions before claiming tests pass. No production or QA deployment, gates, payment, recording or paid runner activation.


## Batch 13 — actual isolated verification evidence and 80% target

The new independent GitHub Actions workflow is active. Run 47845547853 exposed invalid single-dollar function-body quoting in 0134; repaired in b4a9713. Run 47845835530 successfully replayed the full migration chain and reported 21 TypeScript errors. Fixed the reported strict compiler issues in eb234a1, 4e8cd7c and c377925, and fixed the existing no-case-declarations lint error without weakening rules. Run [47846932397](https://github.com/TryumphGym/Tryumph-independent-v2/actions/runs/47846932397) on c377925 completed schema replay, typecheck and lint successfully (lint warnings still exist). The regression job was not yet complete at observation. Earlier canceled regression output (run 47846602235) identified the stale format-version assertion and conflicting repeat private client fixtures. Commit 6dc1e52 updates the expected intentional version 2 export and schedules distinct trainer slots without changing booking constraints. [Latest code validation run 47847178535](https://github.com/TryumphGym/Tryumph-independent-v2/actions/runs/47847178535) was pending at observation; its full result is not established. Documentation-only updates no longer trigger a new run.

The numbered launch inventory is 809 requirements in sections 3–31, excluding section 33 deferred-bank entries. 491 documented GREEN implementation rows, 61 hosted acceptance GREEN, and zero production GREEN remain unchanged. Founder target is 648/809 (at least 80%). Even if all 86 mapped candidate requirements become GREEN, 577/809 (71.3%) is only an optimistic upper bound, leaving 71 more requirements to meet the target. Do not credit incomplete or partially tested candidates. No hosted QA/production deployment, data mutation, payment/recording, secret use or restricted feature activation. Standard public-repository Linux runners only; no paid larger runners or artifacts.


## Batch 14 — complete regression evidence and trainer readiness

Run [47847178535](https://github.com/TryumphGym/Tryumph-independent-v2/actions/runs/47847178535) on 6dc1e52 completed: migration replay, strict typecheck and lint passed; regression **708 passed, 2 failed, 710 total across 153 files (151 passing)**. Among passing files were workout-programs (34), ProgramCatalog (4), member-fitness-calendar (10), MemberFitnessCalendar (7), creator-session-summary (3), live-directory-search (1), member-partner-discovery (1), private account-bound workflows (1), MemberFitnessDataExport (2), ReportContent (3), AccountNoticeCenter (9), TrainerPublicWorkouts (2), trainer welcome guides (6), member matching preferences and playback tests, and founder-operational-insights (2). This is local/isolated CI evidence, not hosted acceptance. Two failed fixtures: member-platform-activity tried to schedule a live in the past, and its private appointments occupied the same slot; Trybe achievement direct UPDATE was denied by table privileges before the trigger. Commit 1302204 corrects fixtures and asserts unchanged achievement text. No scheduling or write authorization rules relaxed. Corrected tests still require rerun.

Commit f81b505 adds 0153 and founder-only trainer readiness counts: current trainer profiles, new registrations in 30 days, trainers with credential records/pending reviews, currently eligible trainers, verified trainers with eligible listings, recent verified visits, and the intersection. Uses only aggregate database data through service-role RPC and existing founder owner binding; no raw identities or private member records returned. Added synthetic isolation and credential expiry fixture. These are current status counts and rolling visits, not historical conversion, recruitment attribution or paid delivery. Candidate coverage added for F26-6c23ab40b7, F26-34c7460795, F26-3587eab8aa (89 mapped candidates total). Workflow concurrency now preserves an ongoing regression run rather than canceling it at every push. No tracker status changed, no hosted QA/production mutation, deployment, paid operations, or restricted gate activation. Target remains 648/809; optimistic candidate upper bound 580/809 (71.7%), requiring at least 68 more beyond that. Latest changes await verification.


## Batch 15 — requirement-level implementation reconciliation and manual operating records

The complete isolated [run 47848039662](https://github.com/TryumphGym/Tryumph-independent-v2/actions/runs/47848039662) on 1302204 passed **711/711 tests across 154 files**, migration replay, strict typecheck and lint. Review of passing tests and applicable frontend/backend code advanced 30 specific implementation rows in ae2cdf5, and this follow-on review advances 14 further rows: F03-035d61494d, F08-8ab28f7b84, F08-9f2c2a7e44, F10-d73a8dd7c2, F10-437672c595, F10-b58a0d7c4b, F12-46df8b2989, F13-c322ccc59c, F14-3a52652f4f, F25-5f0d2bb80e, F25-5ad8c1b6d8, F26-3587eab8aa, F26-73faa50458, F26-e012891f93. Official generated tracker and evidence now record 535/809 (66.1%) implemented on the independent branch. Hosted acceptance remains 61/809; production readiness remains 0/809. Implementation GREEN is not hosted verification. Earlier candidate counts overlap newly promoted rows and must not be added to the new baseline. Remaining to 80%: 113 requirements.

6eb9467 adds migration 0154 and FounderOperatingRecords: configured-founder/admin-checked manual invoice-reported versus forecast hosting/operating cost register with idempotent retry IDs; month totals; current manually entered provider usage, limits and startup-credit balances/expiry observations; no provider calls or financial settlement. Candidate coverage for F26-3e4a8b4c13, F26-da7cfe494e, F26-1badd7c210, F26-496f25fac3, F26-1612081490, F29-1428a9b9db. These are manually reported observations, not complete accounting, provider telemetry, automatically reconciled credit balances or profitability. No seed records or real payments. New migration replay and lint passed in run 47849906366, full latest regression and typecheck results pending at observation. CI now checks generated tracker consistency, which passed on 6eb9467. No QA or production deployment, restricted gate changes, provider activation, or hosted data mutation.


## Batch 15 verification follow-up

The complete isolated [run 47849906366](https://github.com/TryumphGym/Tryumph-independent-v2/actions/runs/47849906366) on 6eb9467 passed **712/712 tests across 155 files**, including founder-operating-records; generated tracker check, migration replay, strict typecheck and lint also passed. Four narrow operating-record requirements advanced to implementation GREEN: F26-3e4a8b4c13, F26-da7cfe494e, F26-1badd7c210, F26-496f25fac3. Manual reporting, not automated provider telemetry or complete accounting, is the implementation. Total implementation: **539/809 (66.6%)**, 48 additional documented requirements compared with 491. Remaining to 80%: 109. The earlier 89-candidate map overlaps credited requirements and is not additive. Hosted acceptance and production remain unchanged. Latest documentation-only tracker updates are not part of the prior CI run; no deployment or provider activation.


## Batch 16 — durable private achievements and creator comparisons

4b272c7 implements migration 0155 and MemberEarnedTryumphs: private, durable, owner-bound awards for recorded workouts/program completion, seven recorded visits, a marked-complete goal, sixty cumulative logged minutes, and return after a recorded break. The existing source records award personal recognition only; no competition, payments, verified exercise or entitlements. The migration recognizes currently available historical facts at migration time, not invented historical award dates. Includes an owner-only export extension and SQL fixture. The first code validation run 47869318110 passed tracker consistency, migration replay, typecheck and lint; full regression was in progress at observation. Better Together and a structured per-friend earned-award reference remain open. Generic Trybe achievement sharing remains separate and opt-in.

dec3364 adds migration 0156 account-bound creator business and session reports, previous equal-length non-overlapping scheduled-period comparison for registrations, attendance, cancellations, private bookings/deliveries/refunds; existing source metric semantics and grants preserved. Includes SQL and updated React fixture. Run 47869715121 pending at observation. Historical cancellation events, withdrawn reservations and revenue recognition not implemented by this comparison.

Independent review of existing passing run 47849906366 and applicable source advanced 15 additional requirements: F06-018ed282fa, F09-6a58008448, F09-6ee18b42fb, F11-814cb61a09, F11-49e5d9e534, F11-fe08e7e568, F14-e200eb3ac4, F19-1cd8ad3964, F23-b6a1f863f4, F25-3db6dba6dc, F25-e7ae43a3ac, F25-d741480d77, F25-bb89b1baba, F25-459ee9e95f, F25-416aed11ac. These are previously implemented narrow behaviors, not newly tested 0155/0156 features. Tracker now 554/809 (68.5%), 94 remaining to 80%. Hosted acceptance 61/809, production 0/809. No deployment, provider activation, paid actions or hosted database changes. Latest tracker-only commit still requires a fresh consistency check.

Run 47869318110 completed with 712 passing and one failing test. The new achievement fixture attempted to supply `completed` directly on goal INSERT, which existing column privileges deny. Fixture now follows the actual member UI sequence (insert goal, then authorized completion UPDATE). No database permissions changed. Awaiting validation of the correction; no achievement tracker credit yet.


## Batch 17 — validated milestones and member product activation

[Run 47870256819](https://github.com/TryumphGym/Tryumph-independent-v2/actions/runs/47870256819) on 428a07f passed **714/714 tests across 157 files**, including private durable achievements and creator session comparison. Migration replay, typecheck, lint and generated tracker consistency passed. The latest tracker reconciliation advances 6 requirements: F08-9c2804e66c, F08-ff6e152c4f, F08-cf137a06e3, F11-e34c070acb, F25-5971153b44, F25-88314897c9. Implementation now 560/809 (69.2%), remaining 88 to 80%. Hosted acceptance remains 61/809, production release-ready 0/809.

fabbd07 adds 0157 Founder HQ mature member activation cohort report based on existing recorded playback starts, enrollment, verified live entry and private delivery. First-week core actions, recorded visit before action, second-week repeat core usage are aggregated with current-member/admin exclusions and minimum cohort 10. No new tracking IDs, personal fitness records, paid conversion attribution, provider calls or financial transactions. Test fixture covers signup boundaries, repeated action deduplication, thresholds and service-role-only read. Run 47871819444 started; new feature not yet credited. No hosted database mutation or production deployment. The newest docs-only changes await tracker consistency verification.


## Batch 17 follow-up — creator content outcomes

c978c40 adds migration 0158, the account-bound CreatorContentOutcomes panel and SQL regression. It reports checkpoint-derived watch minutes rounded down to tens and the percentage of positive-checkpoint sessions reaching 90% of their recorded video duration rounded down to five points; at least ten distinct signed-in viewers are required. It also reports recorded native program paid-order counts, full and partial refunds, pending refunds/open or lost disputes and remaining paid orders without these flags. No payment, settlement, entitlement or recording changes. Watch metrics are reported playback positions, not precise elapsed time or verified exercise. Native paid-order counts exclude external, free and membership enrollments; flags can overlap and counts are not revenue. Candidate requirements F25-388c6f02b7, F25-a89de00eff and F25-f083c20821 still require verification and scope review. Run 47872313957 pending at observation. Run 47871819444 on the founder activation implementation passed tracker consistency, migration replay, typecheck and lint; regression still running. Implementation count remains 560/809; 88 to the 648-row target. No hosted QA or production change, no gate activation, no provider calls or paid operations.


## Batch 18 — verified analytics and private activity history

[Run 47871819444](https://github.com/TryumphGym/Tryumph-independent-v2/actions/runs/47871819444) passed 715/715 tests and [run 47872313957](https://github.com/TryumphGym/Tryumph-independent-v2/actions/runs/47872313957) passed 716/716 across 159 files, migration replay, typecheck, lint, and tracker consistency. Reconciled 5 additional implementation rows (F11-aad75546d0, F11-df884281f1, F25-c98bda0eb8, F25-f083c20821, F26-9e39f26277) against those tests and reviewed existing privacy behavior. Implementation 565/809 (69.8%), 83 remaining to 80%. Hosted acceptance 61/809; release-ready 0/809. Exact elapsed watch time and full discovery/purchase funnels remain open.

388c5e9 adds 0159, private owner-bound daily platform history and date-cursor navigation, derived from retained explicit workout completion, deduplicated verified live entry, private delivery, program step and PDF completion records. It exposes only per-date counts, not content titles, raw IDs, payment details or foreign users. A clear/reset can change derived history, live entry is not class completion, and categories may overlap. Does not create manual journal, financial or attendance records. Candidate F08-4489bcba38 remains partial until verification and review against required durable logging semantics. Run 47876272763 started. No hosted data changes, gate activation or production deployment. Latest tracker changes need consistency verification.

## Integration checkpoint

The separate integration branch fast-forwarded from the latest QA source `993bc41` to independent tip `e68bbb4`. The 211 incoming commits preserve the QA history. They add 27 unique migrations, `0133` through `0159`, with no edits to prior migrations, package dependencies, Wrangler configuration, protected PDF storage or scan contracts. The ten added Programs directory requirements explain the change from 799 to 809 rows.

The incoming tip has 565 implementation-green requirements, 232 partial, 11 missing and one deferred. Hosted acceptance remains 61. At least 83 additional green requirements are needed to reach 648. Migration replay, TypeScript, tracker synchronization, and the local production build passed. Lint returned zero errors and 77 warnings. Full regression and browser results for this integration are tracked separately from the prior 716-test checkpoint.

The gate-off QA Worker and database were left on `15367b8` and `0126`. Hosted migrations, deployment, and provider checks require separate approval. Work in this integration used existing local dependencies and synthetic fixtures at $0 additional cost.

### Integration follow-up

The follow-up brings implementation evidence from 565/809 (69.8%) to 568/809 (70.2%). Three requirements moved to implementation green. There are 80 more to reach 648 and 240 additional non-deferred requirements overall. Hosted acceptance remains 61 and release-ready remains zero.

- `0160` adds private, revocable earned-achievement sharing to accepted friends, mutual partners and eligible Trybes. It uses existing post authorization and exposes only a generic recognition. Withdrawal, friendship loss, block and group departure remove access.
- `0162` adds founder-only second-week trainer retention based on retained product actions, with small-cohort suppression. Sign-in retention remains a separate series.
- `0163` preserves private completion dates after repeated saves, with a separately labeled legacy approximation. Clearing marks removes them from the derived view. It creates no new verified exercise, manual workout, billing or entitlement.
- Public, creator and program video signing now share the same permitted-category and genuine-account checks. Registration-required grants are short-lived and still respect existing entitlement expiry. Raw CDN and protected delivery behavior requires separate hosted acceptance.
- Founder HQ now prioritizes safety, urgent support, refund, appeals and delivery alerts using existing owner-only counts. Continuous monitoring and support-case workflow are still partial.

The initial parallel regression run reached a database fixture setup timeout and the development browser run reached a hydration timeout while dependencies were symlinked. The follow-up validation uses local worktree dependencies and separates browser and database runners. Neither initial run is evidence of a passing matrix.


## Integration validation and discovery consistency follow-up

[Run 47882450879](https://github.com/TryumphGym/Tryumph-independent-v2/actions/runs/47882450879) on 1c628dc passed **729/729 regression tests across 165 files**, schema replay, strict typecheck, tracker consistency, lint and isolated production build. Browser matrix was **44 passed, 4 failed**; all failures in the same synthetic member goal/workout journey (missing required goal metrics in mocked row and navigation interrupted after onboarding skip). 4dcf5c2 restores the fixture shape, waits for the member home before navigation and preserves route-specific clear-filter accessible names; browser rerun required. No authorization checks weakened.

743a07b adds reusable removable active-filter summary and clear-all controls to on-demand, live, trainer and program discovery, including readable labels and recommendation removal. Focused component fixture added. Existing search contracts and eligibility are unchanged. Program focus filters remain visible outside the advanced panel. Latest UI and fixture changes await fresh CI. Broader filter redesign and Trybe discovery still open.

Reconciled 6 specific prior community reference and invitation implementations (F09-33cd5e40bb, F09-c00a65bc74, F09-f3000ee97a, F09-bf2af5f4c7, F09-a57e423492, F09-87415c52a2) against integrated passing tests and source review. Implementation now 574/809 (71.0%), 74 to 80%, 234 non-deferred implementation rows remain. One explicitly deferred requirement stays in denominator. Hosted acceptance 61/809; release-ready 0/809. No hosted deployment, provider activation, spending or hosted database change. Latest tracker-only update awaits consistency check.


## Integration continuation — trainer experience and community safety

ea0b16f adds optional public self-reported coaching experience (bounded whole years 0–80, null for unavailable), editable in Studio and shown on verified trainer profiles and directory cards. Public allowlisted projection validates the number, labels it as self-reported and leaves verified qualifications separate. Uses existing profile extra storage, no new provider calls or credential claims. Candidate F13-53e5e7c5a8 remains pending regression and hosted acceptance.

adf9172 adds migration 0164 for whole-Trybe reports using the existing content_reports queue, with a separate textual group key and the established report UUID contract. Preserves existing report targets and shared rate limit, account binding and admin review audit. Restricts private/invitation-only group reports to users who can see the group; exposes no additional private evidence to the reporter or community owner. Admin safety queue shows the group key. Includes synthetic SQL and component regression for the RPC. Candidate F09-637d7becb9 remains pending verification.

Run 47883186243 on 743a07b: migration replay, typecheck, lint and isolated build passed; new ActiveDiscoveryFilters component passed; 729 of 730 tests passed, one program-filter test failed on the changed clear-button name. The following commit 4dcf5c2 restored that accessible name, along with the prior browser fixture corrections. Queued intermediate runs were superseded by newer pushes; final cumulative revision requires a fresh complete run. Implementation tracker unchanged at 574/809 (71.0%). No hosted changes or paid resources. No additional founder approval requested.


## Integrated evidence reconciliation

Reconciled 6 narrow requirements against the fully passing integrated run 47882450879 and current route/report source: F13-06ea17a898, F13-e180cf0d87, F26-2b66ffd9f2, F26-013f502c23, F26-1612081490, F30-22e58e92bd. These credit already-built trainer and live discovery filters, owner-facing prioritized operational review, separate manual cost estimates, and explicitly unavailable provider/financial observations. This is not evidence of new hosted acceptance, automated financial reconciliation or live provider monitoring. The tracker now records 580/809 (71.7%) implemented; 228 non-deferred requirements remain, 68 to 80%. Hosted acceptance 61/809, production 0/809. Latest cumulative experience/group-report regressions and browser matrix are still pending; no credit for those new changes yet. No deployments, hosted migrations or paid actions. New tracker-only revision requires consistency verification.


## Verified integration follow-up

Run [47884421760](https://github.com/TryumphGym/Tryumph-independent-v2/actions/runs/47884421760) on adf9172 passed 732/732 tests across 168 files, migration replay, typecheck, lint and isolated production build. ProgramCatalog clear-button regression is repaired. Trainer experience and whole-Trybe reporting requirements (F09-637d7becb9, F13-53e5e7c5a8) now credited based on focused passing tests and reviewed UI/backend bindings. Browser job still running at observation; newer ReportContent component test on d44d23f queued in 47884595617. Implementation 582/809 (71.9%), +8 since 574, 66 to 80%, 226 non-deferred remain. Hosted acceptance unchanged 61/809, release-ready 0/809. No production or hosted changes. Latest documentation reconciliation not yet checked by CI.


## Larger integration batch

[Run 47884595617](https://github.com/TryumphGym/Tryumph-independent-v2/actions/runs/47884595617) on d44d23f completed fully green: **733/733 regression tests, 168 test files; 48/48 isolated browser tests; migration replay, strict typecheck, lint, build and tracker consistency passed.** Reconciled 20 existing implemented requirements with specific focused tests and source review (F07-0595ff0fc3, F07-7ea68d1e45, F07-dfe7d65be5, F07-862e8fbef4, F09-2a8b2b5a4b, F09-8584c2170b, F09-a17ba2e01f, F10-3373abf56b, F10-1023eeab6b, F10-09508af101, F10-ae757dfed6, F12-b60f6fcf7c, F12-b0ae07568a, F12-115a24ff50, F12-ce0790ee64, F12-df13341da5, F14-895b7e4fb3, F19-30d8ab9a69, F29-1428a9b9db, F31-1ce129fa8e). Narrow implementation credit does not establish hosted acceptance, automatic provider monitoring, full accounting, protected subscriber moderation roles, or unapproved paid/health/photo workflows. Implementation now 602/809 (74.4%), +20 versus 582, 46 to 80%, 206 non-deferred requirements remaining. Hosted acceptance 61/809, release-ready 0/809. Latest docs consistency check pending.

New substantive code: ab376af adds migration 0165 with a separate explicit trainer permission for current and future multi-goal titles/completion marks only, no automatic inheritance from legacy consent, audited owner-bound read, revoke on block/end, and account-keyed panel. No private metrics or core observations shared. Adds Trybe active-filter summary and reset. ebebf20 adds trainer-filtered direct navigation from program detail and trainer profile to workout/live directories using existing access rules. 60c902d closes subscriber-exclusive main feed aggregation gap through the existing RLS query, without granting any entitlement or requiring a follow/join. Includes focused SQL and React test updates. New code is not counted in the above implementation increase pending cumulative validation run 47889648845. All changes remain isolated; no QA or production deployment, hosted data change, restricted gate changes, or additional paid provider actions.

Run 47889648845 passed migration replay, tracker consistency, lint and build; strict typecheck caught two optional-prop annotations under exactOptionalPropertyTypes. Both annotations corrected to explicit string | undefined; fresh cumulative CI required. No change to access policies or runtime behavior.

## December 7 continuation — verified evidence and directory isolation

Run [47890125799](https://github.com/TryumphGym/Tryumph-independent-v2/actions/runs/47890125799) on fb493e5 completed successfully in all five jobs: schema replay, strict typecheck, tracker consistency, regression, browser, lint and isolated build. Reviewed the multi-goal consent, subscriber main-feed query and all five discovery search entry points; credited F07-9abcdc00f0, F09-00360cfe6c and F13-fd65619381 only for implementation. Implementation now 605/809 (74.8%), 43 to 80%; 203 non-deferred requirements remain. Hosted acceptance stays 61/809, release-ready zero. ec75f73 also scopes member Trybe directory cache and filter state by viewer, disables forward paging during query errors, and adds a focused search, filter, paging, reset and account-switch regression. That new code awaits its own cumulative CI, and no additional tracker credit is claimed for it. No hosted QA or production changes, restricted gate changes, or paid provider actions.

## December 7 continuation — program navigation and reviewed feature evidence

Run [47892910783](https://github.com/TryumphGym/Tryumph-independent-v2/actions/runs/47892910783) completed green on ec75f73. Reconciled six previously implemented requirements from that tested source: per-goal indicators (F06-d72a016fea), advanced filter disclosures (F13-51073cb158), active filter summaries (F13-63580bd59a), clear all (F13-e5bcde3313), trainer recruitment and activation readiness counts (F26-6c23ab40b7, F26-34c7460795). No claim of historical recruitment attribution, medical review, new hosted acceptance, or paid feature activation. Documented implementation 611/809 (75.5%); 37 more to reach 80%; 197 non-deferred remain. Hosted acceptance 61/809; release-ready zero.

New commits c9f57d7 and a9f1e23 connect trainer-specific program directory links from eligible workout/live cards, trainer profiles and Trybes, preserve removable trainer selection and private library access, validate program draft metadata before saving, prevent duplicate concurrent draft submission, and distinguish nested video demonstrations in the draft media-format preview. Added catalog, builder and isolated SQL regression cases for trainer filtering, estimate clearing/bounds and reviewed video duration precedence. These are candidate implementation changes pending the cumulative CI matrix, not credited to the percentage. Earlier 0bcc230 individual filter and empty-state changes also await full cumulative validation. No hosted migrations or deployments, no restricted gate changes, no provider spending.

Follow-up: run [47893345971](https://github.com/TryumphGym/Tryumph-independent-v2/actions/runs/47893345971) on 0bcc230 completed successfully; credited individual filter removal and useful empty states (F13-e9e05b9eaa, F13-0d80934358). Implementation 613/809 (75.8%), 35 to 80%, 195 non-deferred rows remain. New program changes still await cumulative CI. Hosted acceptance 61/809 and release-ready zero remain unchanged. Latest tracker regeneration consistency check pending.

## December 7 continuation — Studio library and schedule

Run [47893911755](https://github.com/TryumphGym/Tryumph-independent-v2/actions/runs/47893911755) on a9f1e23 passed all five jobs, including **741/741 regression tests in 170 files**, isolated browser matrix, migration replay, strict typecheck, lint and build. Reconciled F19-589016b4ac, F19-b8d0c414d8, F25-388c6f02b7 and F13-3f6badfa3d based on the passing source, focused tests and route review. Reported watch minutes are not exact elapsed watch time; no hosted PDF scanning or new paid actions are claimed. Implementation 617/809 (76.3%), 31 to 80%, 191 non-deferred requirements remain. Hosted acceptance stays 61, release-ready zero.

New code 9c472fb and 5c4d58d integrates the existing full workout editor in Studio, displays review feedback and loading/error/empty states, refreshes library data after save, binds edits to the current owner and original edited fields, and adds content-type filtering and current-month navigation to the unified schedule. Expanded SQL fixture covers live, workout release and Trybe post sources; component regression covers schedule filter, month navigation and identity isolation. Fresh cumulative validation pending; no tracker credit for these new Studio changes yet. No production or hosted QA deployment, no provider spending or gate changes.

## December 7 continuation — founder reporting, Spotlight draft safety and ad-free guardrails

The prior validated implementation count stays **617/809 (76.3%)**. Run 47894671580 and subsequent run 47894855004 each failed the new Studio scheduling fixture because the synthetic trainer lacked the existing live credential/payout prerequisites (not a product permission regression). The fixture was corrected with synthetic eligibility and protected video data; no rules weakened. New commits:

- 3e38f9f: service-only bounded receipt aggregation (0166) and Founder HQ source-specific receipt/fee/refund report. No cross-source total or platform revenue, obligations, profit or cash-flow claim. Existing configured-founder server authentication retained; no new public receipt access.
- cedf9ac: Founder HQ evidence-tracker snapshot and per-area counts with consistency checks; not a live deployment/provider status report.
- 1654b81: Spotlight workout draft target, current public workout/program eligibility, account-bound saves, cancellation after content/credential expiry, limited admin column grants, review status and draft UI loading/error handling (0167). All campaigns remain draft/cancelled; no price changes, paid placement, checkout or actual impressions.
- 0168: parity between player, sponsor request, measurement and verified settlement for eligible water-break sets; invalid legacy markers cannot create new recognized ad earnings. Existing 50/50 split after fees is unchanged.

Candidate requirement coverage includes F26-ae80ee37c4, F26-ce4a308620, F26-3ed2a0c297, F26-4611b69883, F24-e784cad361, F24-0bb1f546ae, F24-d39013e59d, F24-e42e90863f, F24-dfef7157f5, F15-dc3e876e68 and F27-408beaa1ff. These are candidate improvements, not credited completions; several require additional accounting, privacy, placement or hosted acceptance. New tests have not yet passed. 31 more implemented rows needed for 80%; no hosted QA, production, payment/provider or gate changes.

## December 7 continuation — discovery controls, affiliation privacy and regression repairs

Run [47897048528](https://github.com/TryumphGym/Tryumph-independent-v2/actions/runs/47897048528) completed with passing build, lint, strict types/schema replay and browser jobs; regression 745 passed, 2 failed in fixture setup (legacy invalid water break correctly rejected at insert; inconsistent UUID/text parameter in synthetic Studio schedule). Repaired both fixtures in this revision. The invalid legacy test asserts the ordinary guard rejects the row, then seeds the historical case within a disposable isolated test transaction and restores triggers before checking settlement. No application safeguard or hosted database setting is relaxed.

Four separately supported requirement rows advanced on their passing focused tests: F26-4611b69883 launch readiness, F26-6e7e1c48c6 categorized support delivery, F26-3ed2a0c297 distinguish marketplace volume from revenue, F27-408beaa1ff recognized workout-ad split. Documented implementation 621/809 (76.8%), 27 to 80%, 187 non-deferred remaining. This is not a fully green cumulative run, hosted acceptance stays 61 and release-ready zero. No credit for full financial reconciliation, paid placement, ad-free legacy settlement or unified schedule until appropriate validation.

New candidate code e97da1a unifies quick filters across all five directories, collapses advanced panels, sorts workouts within existing safety match groups and puts unknown coaching rates last; new unit/component tests. 7b2f1da adds 0169 private-by-default per-public-member-Trybe affiliation sharing with mutual unblocked friends, individual revoke, removal on membership deletion and invalidation on restricted admission. No sharing of private/invitation-only communities; no change to authorized post visibility. Added isolated SQL regression. Both changes await cumulative CI, no tracker credit yet. Production and hosted QA unchanged, restricted gates disabled, no provider spending.

## December 7 continuation — focused discovery and Studio validation

Run [47899122660](https://github.com/TryumphGym/Tryumph-independent-v2/actions/runs/47899122660) on e97da1a: browser, build, schema/types and lint passed; regression 748 passed, 2 failed on the two pre-correction fixtures. This run predates f46bb9a. QuickDiscoveryFilters and discovery-sort passed, together with catalog regressions. Credited F13-108b43129f and F13-8981a40104 based on their focused passing evidence. Implementation 623/809 (77.0%), 25 to 80%, 185 non-deferred remain. Hosted acceptance 61/809; release-ready zero.

New a0016f9 adds load locking and account-change protection to the Studio workout editor, refreshes the library when focus metadata changes, and adds full-editor save/conflict/account-switch regression plus browser keyboard/reset/narrow-layout matrix. Follow-up adds affiliation save confirmation and owner/viewer switching component coverage. Latest cumulative test has not yet appeared for the post-f46bb9a branch; no additional implementation credit for these unverified changes. Existing paid/provider gates, production and hosted QA unchanged.

## December 7 continuation — membership growth, analytics privacy and fullscreen

Implementation remains **623/809 (77.0%)**, 25 additional requirements needed for 80%. Hosted acceptance 61/809 and release-ready 0. GitHub run [47900039354](https://github.com/TryumphGym/Tryumph-independent-v2/actions/runs/47900039354) on 9e8f79a was queued; run 47900222895 on a0016f9 ended in startup_failure with no jobs. These are not passing validation results, and the latest commits have not yet been verified.

- ae1f514: migration 0170 and Studio membership growth report, including distinct starting/ending paid coverage, first retained payers and gain/loss cohorts, based on current retained receipts. Duplicate coverage collapsed by member; refund and dispute exclusion; rounded counts and small cohorts suppressed; owner and date-window checks; isolated SQL regression. No new billing or settlement action.
- 21c1b72 and this follow-up: remove automatic legacy third-party browser telemetry initialization while preserving explicit first-party reports; no vendor activation from a configured key; update candidate privacy disclosure and regression. Add named fullscreen control to the shared workout player (including program playback) using the enclosing playback surface so water-break overlays remain in scope; native/provider fallback and failure test. Do not claim provider caption availability or hosted fullscreen acceptance.

Candidate coverage F25-4d76b5b669 (membership growth), F25-f9e85bcad4/F25-8134579bbb (privacy/disclosure), F14-31c48eca22/F14-613fbb156d (fullscreen/accessibility) remains pending appropriate regression and provider/privacy acceptance. No production or hosted QA changes, restricted feature gates unchanged, no provider spending. The older 748/750 regression run predates the two corrected fixtures; do not reuse its result as verification of those fixes.

## December 7 continuation — ten-item implementation batch

New commits 6a8b972 and c88e3ab: (1) verified public trainer-profile link in typed community sharing; (2) program references use discoverable eligibility; (3) explicit fee completeness and separate accounting labels; (4) profit versus cash-flow distinction with unavailable states; (5) founder technical backlog counts and prioritized area list; (6) account-local Studio workout/playlist library; (7) exact-ID deletion only, with confirmation and no storage removal or title fallback; (8) account-bound upload checks and duplicate submit lock; (9) review-status and public/protected scope filters, with refresh after playlist changes; (10) dedicated no-results state. Regression files added for typed reference, accounting views and tracker blockers. These are ten engineering changes, not ten independently validated requirement completions.

Credited two previously built, narrowly scoped Studio requirements F22-821570940e (content drafts) and F22-a0d1a9e94f (subscriber-exclusive releases) on focused passing regression evidence in run 47899122660: creator-studio 34/34, creator-marketplace 22/22, CreatorTrybePublisher 3/3, TrainerProgramBuilder 4/4, scheduled creator posts 4/4. Implementation **625/809 (77.3%)**, 23 to 80%; hosted acceptance 61, release-ready zero. No credit for the newest untested implementation; no accounting reconciliation, paid placement, storage deletion, production, hosted QA or provider gate changes. Run 47900039354 still queued and 47900222895 startup_failure with zero jobs. Latest commits are not yet shown in Actions. Preserve all safeguards; use fresh isolated CI rather than rerunning stale commits.

## December 7 continuation — cumulative browser/regression evidence and reservation privacy

Run [47902856542](https://github.com/TryumphGym/Tryumph-independent-v2/actions/runs/47902856542), on 6a8b972, executed all five jobs. Build, lint and browser matrix (52/52) passed. Regression 760/761 passed, including affiliation privacy, ad-free settlement parity, Studio editing, membership growth, typed trainer references and readiness parser. Strict types failed three test-only TS4111 index-signature accesses in MemberTrybeVisibility.test.tsx, corrected in 00d1a61. The single remaining regression failure is a synthetic CreatorContentSchedule fixture with invalid default duration; explicitly set 20-minute workout and 30-minute live fixture, no rule changes. Fresh cumulative validation required.

Nine independently supported implementation rows advance: F13-923213ea03, F13-cbad04f711, F04-ef9a6220f9, F09-daa00a436a, F15-dc3e876e68, F22-03743533c9, F22-35f087d446, F25-4d76b5b669, F26-65bbef5e27. **634/809 (78.4%)**, 14 to 80%; hosted 61/809; release-ready 0. No credit for full green CI, unified schedule, or provider activation.

New uncredited changes: f0650f7 migration 0172 adds explicitly revocable individual friend and joined member Trybe reservation audiences with combinations, no financial writes, and account-bound release edits; 00d1a61 adds separate token, legacy booking, live checkout and verified ad source rows in Founder HQ with no cross-source sum, repairs test typing and upload exception handling; ecf20e5 adds client allowlists on all optional discovery telemetry fields. Reservation audiences are restricted to discoverable upcoming scheduled classes; private appointments and subscriber-only classes excluded. New code awaits fresh isolated CI and hosted acceptance. No production, hosted QA, paid provider, restricted gate or compensation changes.

## December 7 continuation — reservation sharing validation and playback/report safeguards

Run [47904433344](https://github.com/TryumphGym/Tryumph-independent-v2/actions/runs/47904433344) on f0650f7 completed: build/lint/browser passed, 761/762 regression tests passed. New live-reservation-audiences SQL test passed. The schedule fixture still used missing duration and strict test index-signature fixes were absent in that older commit; both corrected on the latest integration branch. Credited F11-2e4b9cc242, F11-9c8f4b5e33, F11-cc11ad44f7 on the focused reservation evidence. Implementation **637/809 (78.7%)**, 11 to 80%; hosted 61/809; release-ready zero.

New fc0bb2b adds named play/pause controls for unsynchronized workout playback, wrapper fullscreen entry/exit and water-break containment tests, extra share reschedule/block cases. 47ab2a7 validates creator analytics responses and shows explicit unavailable/no-record states rather than fabricated zeroes, including suppressed cohorts; adds negative regression tests and a valid trainer fixture. Latest candidate awaits full CI; run 47905154962 on fc0bb2b in progress. No provider calls, production or hosted QA changes; restricted gates remain off. No new implementation credit for untested controls or report validation.
