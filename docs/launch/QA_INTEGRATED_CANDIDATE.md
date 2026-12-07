# Integrated QA release review — December 4, 2026

Application candidate `0581adb22892d742ca2b2006e02815c283c53fa2`. The isolated targets are only Worker `tryumph-qa` and Supabase project `nrnivekaxbmkkpvyuwyp`. The settings API reported Worker version `b8cc837e-138f-4d4f-be41-eaa10ccd1dab` at 100%, and Supabase reported migrations through `0082`. These are hosted baseline observations. The rollout evidence below records the subsequent approved deployment. The clean build and Wrangler dry run passed. Worker entrypoint SHA-256 is `fc332826ca6f350d3bbd4deecf494e77a9580c01614af57e9da6b7f682e0489b`. The target-specific review configuration SHA-256 is `c4be042bd6eef62cf659964f24933e62f730261dd8dcc642cddee58af36dc9ca`. A read-only QA preflight found zero public posts in the restricted postpartum Trybe, one versioned synthetic PDF and zero checkout, earnings or recording rows.

| Migration | SHA-256 |
| --- | --- |
| `0083_program_download_uniqueness.sql` | `3f3b972981fa6d08713a154b493778f86c303873719d94b391e2343905efab0d` |
| `0084_program_pdf_scan_attestations.sql` | `458ebdf3c8d43a09f129dce63cb5b2d51e5ff55beb3a87bb7bb57c3a785af95c` |
| `0085_private_trybe_admissions.sql` | `77b29a29f8e18bf2c0282941251d4af87b77b8fd653edf74850ed3e78cc66f83` |
| `0086_coaching_progress_permissions.sql` | `f4e43c373d3cbff68b88dd01e3362580b1833d4b5fe1bd2090c199d18723e598` |

## Exact QA acceptance change

1. Re-read QA project and Worker identities, live binding names, active Worker version and schedule, current migration ledger, existing private object version and restricted Trybe visibility. Stop on a different target, provider resource, open gate, unresolved public post in the restricted group, or migration mismatch. Preserve existing QA secrets.
2. Apply `0083`, deploy this exact Worker artifact with the reviewed QA configuration, then apply `0084`, `0085` and `0086` in order. The new reviewer preview fails closed without its RPC. The worker-first transition for `0084` keeps old service-role preview logic from bypassing the new reviewer authorization after migration.
3. Initially keep `CREATOR_MEMBERSHIPS_ENABLED=false`, `STRIPE_EXPECTED_MODE=test`, `STRIPE_AUTO_RECONCILE_TRANSFERS=false`, `STRIPE_RECONCILIATION_ENABLED=false`, `LIVEKIT_QA_ATTENDANCE_ONLY=true`, `LIVEKIT_QA_SANDBOX_PAYMENTS=false`, `PROGRAM_DOWNLOADS_VERIFIED=false`, `PROGRAM_NATIVE_CHECKOUT_ENABLED=false`, `BUNNY_PROGRAM_MEDIA_VERIFIED=false`, `COMMUNITY_PHOTOS_VERIFIED=false` and `COMMUNITY_FEED_ADS_VERIFIED=false`. Keep payment room and deadline unset, preserve the five-minute cron and current isolated provider IDs. No production routes, R2 or queues are included. QA recording remains disabled.
4. Verify the applied migration ledger and active Worker version, required bindings and safety gates. Run unsigned webhook denial, baseline community roles and direct API negative cases. Then exercise synthetic private Trybe admissions, message controls and separate goal/manual-history sharing, including revoke and end. Capture acceptance by exact code and schema.
5. Media remains a separate optional test step. Verify direct CDN denial using the existing short trial fixture and its CDN hostname. After separate gate approval, exercise an entitled playback and expiry with the QA library only. Isolated PDF proof and human review can be prepared while delivery is off. A later controlled delivery-gate window needs explicit approval. Stripe v2/provider payments and recording are excluded from this rollout approval.
6. On app regression, stop further gates and assess rollback compatibility. If `0084` was applied, the previous Worker is unsafe for reviewer previews with service-role storage. Use a reviewed forward fix or compatible rollback that preserves this boundary. Do not undo additive consent or audit data.

**Approval wording.** “I approve QA-only rollout of commit `0581adb22892d742ca2b2006e02815c283c53fa2` and migrations `0083`–`0086` using the listed gate-off configuration. No production, financial testing, further gate activation, recording or additional spending.” Review time about 5–10 minutes. For Bunny, open the protected library `831745` in Stream and copy its CDN hostname from the library API details. Check Billing for the current trial balance. Share only the hostname and balance. Keep tokens and keys private. That read-only check takes about two minutes. [External review materials](EXTERNAL_REVIEW_PACKET.md)

## Verified evidence and measured blocks

- Exact archive passed typecheck, isolated replay through `0086`, build, QA dry run and **475 tests across 73 files**. The serial suite took 108.76 seconds. The shorter 19-case focused run took 4.85 seconds after fixing its local fixture ID.
- First instrumented work window, 12:43:25–12:45:12 p.m. Central on December 4, covered baseline and 3 hosted community regressions in 13.9 seconds, external source checks and an initial PDF regression. Recorded window at least 1 minute 47 seconds.
- Resumed instrumented work window, 5:35:10–5:39:49 p.m. Central, covered one new hosted Storage token-format check, coaching UI and SQL acceptance locally, integration tests and candidate packaging. Recorded window 4 minutes 39 seconds, including automated verification. The intervening environment gap is excluded. The combined 6 minutes 26 seconds is observed wall time for those windows, not a complete measure of agent hours or a sustainable weekly rate.
- First rollout moves the target closer by clearing local integration and preflight. The calendar forecast remains conditional. Shared-calendar lifecycle, additional coaching and tracking scopes, signed Bunny/direct-CDN access, hosted PDF delivery, Stripe v2 sandbox parity, paid acceptance, recording and qualified sign-off are still open.


## Approved rollout and hosted evidence

- Preflight repeated the artifact and configuration checksums, all migration hashes, exact QA origin/project and Worker identity, locked switches, active baseline version, cron, and QA data checks. The private PDF bucket remained private with one versioned synthetic PDF. The restricted Trybe had zero public posts. There were zero legacy approvals and zero drafts or editions to normalize.
- Applied `0083`, deployed the exact build to `tryumph-qa`, then applied `0084`, `0085`, and `0086`. Verified deployed source tag `0581adb22892d742ca2b2006e02815c283c53fa2` and Worker version `07a4bfb7-34ad-412d-a962-8d5d9ba19fac` serving 100%. Verified the five-minute cron and the existing locked financial, PDF, media, ads and recording configuration.
- Supabase migration ledger records `0083` at `20261204235449`, `0084` at `20261204235543`, `0085` at `20261204235550`, and `0086` at `20261204235554`.
- Rollback-only authenticated QA SQL passed direct private join denial, pending replay, outsider review denial, authorized approval/replay and visibility. It also passed isolated block/mute/read changes, monotonic read cursors, outsider denial, separate coaching consent, auditable reads, revoke and end. No synthetic rows were retained. The hosted database still had zero payment, earnings and recording rows.
- The same-browser synthetic member sign-out and switch check passed. The private coaching panel disappeared on sign-out and loaded for the second account. This is a hosted identity-switch smoke check. Local tests exercise delayed-response and draft isolation.
- Unsigned Stripe platform, Connect and LiveKit requests each returned HTTP 401. The unscanned PDF was readable by its synthetic owner and denied to admin reviewer, unrelated member and anonymous readers. The protected Bunny fixture unsigned HLS playlist and direct 360p MP4 both returned HTTP 403. Signed playback and approved PDF delivery remain separately gated.
- Three hosted community checks and ten role journeys passed after routing the test runner through its trusted HTTP client. The first standard role run hit a runner certificate error and was rerun without weakening certificate checks. No app rollback was required.
- The full corrected hosted Playwright suite finished 13/13 in 52.7 seconds. A supplementary two-account coaching UI request was inapplicable to the available public trainer fixtures because none offered coaching on its public profile. The run made no relationship row or offer change. The authenticated hosted SQL journey and account-switch smoke passed, and full browser coaching acceptance still needs a consenting synthetic trainer fixture with coaching enabled.

## Follow-up product candidate and approved rollout

Application candidate `3d68b52395fe46c76acef63892593aebb56668f7` targets only the existing `tryumph-qa` Worker and Supabase project `nrnivekaxbmkkpvyuwyp`. The read-only Cloudflare check confirmed active version `07a4bfb7-34ad-412d-a962-8d5d9ba19fac` at 100%, the existing test provider identifiers, locked switches and five-minute cron. The last verified hosted database ledger ends at `0086`. Approval for the earlier rollout does not authorize this candidate.

| Ordered QA migration | SHA-256 |
| --- | --- |
| `0087_member_fitness_calendar.sql` | `4825ecaae87579c778b7a22b944b614d432fda001ac0451e69680a6d0370a04f` |
| `0088_trybe_invitations.sql` | `652556f2bde503278908ce2c1868aaba426aaf237bbb9c554e69afb036f82001` |
| `0089_partner_workout_invitations.sql` | `06442323734cc6d110d5eac913b92d98f6a3cb0e654b4ad6faa0008c80b3134f` |
| `0090_trybe_owner_post_moderation.sql` | `ae93cef86cef5d82c0337ab650207775abcd9cda31de32ec7239db62ac3ce6fc` |

1. Repeat the earlier QA identity, isolation, storage, binding, security and data preflight. Confirm the ledger still ends at `0086`, capture the new-object baselines and verify the existing reviewer preview and PDF storage protections. Stop on drift.
2. Apply `0087` through `0090` in order, then deploy the exact built Worker. The deployed baseline does not call these new calendar and moderation queue functions. `0090` preserves administrator post controls, and none of these migrations changes the reviewer authorization boundary.
3. Preserve the earlier locked settings and QA resources listed above. Keep AWS, Stripe, LiveKit, Resend, and Bunny provider configuration untouched. No billing tests, spending, recording or gate activation are included.
4. Verify active Worker version, unchanged gates and complete Supabase ledger. Repeat private admission, account-switch, communications, coaching and reviewer regressions. With synthetic accounts only, exercise manual plan sharing and withdrawal, standalone and trainer Trybe access, invite acceptance and retry, private workout timing, unpartner and block revocation, and owner pin, hide and restore. Check outsider denial, administrator holds, author deletion, and mobile access. Confirm financial and recording ledger counts are unchanged from the preflight baseline.

The clean application build and Wrangler dry run passed. Worker entrypoint SHA-256 is `a20babacd44f1d663d462d8b423506bfc8614f268c2b9ccd1ae03a3f560516e7`. The target-specific Wrangler configuration SHA-256 is `c4be042bd6eef62cf659964f24933e62f730261dd8dcc642cddee58af36dc9ca`, identical to the prior reviewed config. Typecheck and ordered local migration replay passed.

The complete local suite passed 497 tests across 80 files in 121 seconds. The QA homepage smoke check passed and the Bunny CDN rejected an unsigned request for the synthetic playlist. The new application remains pending hosted acceptance.

### Follow-up rollout evidence

- The read-only preflight matched the four migration hashes, built entrypoint, exact live-derived configuration, QA identities and migration ledger through `0086`. New relations were absent. The private PDF bucket held one versioned object with both select policies and a scan-guarded, service-only reviewer RPC. Both the baseline and the candidate call that guarded RPC. The preceding integrated version is the only reviewed fallback.
- Applied `0087` at `20261205045955`, `0088` at `20261205050002`, `0089` at `20261205050008`, and `0090` at `20261205050015`, then deployed the reviewed application to `tryumph-qa`. Cloudflare reported version `d5482ba8-041c-4ae0-84bd-e1f7c36ec9e8` at 100% with tag `3d68b52395fe46c76acef63892593aebb56668f7`. The same locked flags and five-minute schedule were verified after deployment.
- Hosted authenticated rollback-only tests passed group creation replay, trainer-group access, invitation-only concealment and membership acceptance replay, private plan sharing and withdrawal, workout invitation deduplication and private acceptance time, unpartner and block revocation, pin/hide/restore, administrator holds, and author-deletion protection. Regression tests passed private admissions, messaging controls and coaching grants, audit and revocation. Desktop and mobile synthetic sign-in and account-switch checks passed. Mobile passed private plan creation, editing and deletion, plus the empty workout invitation inbox, coaching access history and the group creation entry.
- The PDF bucket stayed private and unrelated synthetic members received no reviewer paths. Checkout, private payments, earnings and recordings remained at zero. One pre-existing, nonfinancial Stripe account-state row remained. The rollback-only fixtures left no rows in the new feature tables.
- A later browser run covered private Trybe creation, invite delivery and acceptance across both synthetic accounts. The recipient could not see the group name before acceptance. After a member posted, the owner pinned, hid and restored the post. The temporary group and posts were removed. Two hosted social API scenarios and ten browser role smoke checks also passed. The test runner used installed Chromium for mobile because its bundled browser was unavailable.
- The hosted workout invitation browser run used two synthetic accounts and one synthetic catalog row. The sender issued an invite, the recipient accepted and received one plan, and the sender saw the accepted response without the private plan or time. The temporary plan, catalog row, invitation and friendship were removed.

### Next gate-off candidate for review

Application `d84b97afe5202692a0f16b8e32d8e9a04c3e9d2f` built and passed the Wrangler dry run. The Worker entrypoint SHA-256 is `bef28856ecf4a237766a8d80e6158023768e8f9e545f6a8ed2d049d40b4e1f65`. The reviewed gate-off configuration SHA-256 remains `c4be042bd6eef62cf659964f24933e62f730261dd8dcc642cddee58af36dc9ca`.

| Ordered QA migration | SHA-256 |
| --- | --- |
| `0091_trybe_member_removal.sql` | `45496fa775096fde0e84eaa45cadfbf330ce105ad45390dfb2a9a06681b26c56` |
| `0092_program_pdf_review_queue.sql` | `87078b44c0770bab540ecb535bd331c1110f8d5b78a1a66d02fcef4af5ce53f2` |

After separate approval, repeat identity, ledger, fixture, storage, binding and rollback preflight against the currently deployed `d5482ba8-041c-4ae0-84bd-e1f7c36ec9e8` and QA database through `0090`. Apply `0091` then `0092`, then deploy the exact Worker. The previous Worker retains its protected reviewer function and can operate without the new roster and review queue. Test removal, stale invite denial, fresh readmission, calendar messaging navigation, and the held and unauthorized PDF reviewer states. Keep the same QA targets, disabled gates and five-minute cron. Stripe v2 code is isolated from application routing. Hosted scanner recording, media gates, recording and payment scenarios require their own authorization.

The follow-on local suite passed 507 tests across 84 files in about 128 seconds. TypeScript, ordered isolated migration replay and seven scanner transport tests also passed.

### Gate-off deployment evidence for 0091–0092

- The resumed preflight confirmed exact hashes, identical target-specific configuration, private storage, guarded reviewer RPC compatibility and zero scans. The ledger showed `0091` had already applied at `20261205052115`. It was not reapplied. `0092` applied at `20261205125538` before deploying the pinned application.
- Worker version `99167c8f-957e-400a-9fac-7990b7ae3b5f` serves 100% of `tryumph-qa` with tag `d84b97afe5202692a0f16b8e32d8e9a04c3e9d2f`. The five-minute schedule and disabled gate configuration matched preflight.
- Hosted rollback-only authenticated SQL passed roster visibility, non-owner denial, member removal, stale invitation denial, and fresh invitation readmission. It also passed the administrative PDF hold and ordinary member denial. The hold used a rolled-back asset row for the existing versioned synthetic object because the baseline queue was empty. Member and admin browser role checks are separate from this database evidence.
- Chromium passed same-browser switching and coaching panel isolation. It also passed calendar-to-partner messaging navigation through the existing conversation composer. No message was sent. Checkout, private payment, earnings, recording and PDF scan counts remained zero.
- All ten hosted browser role smoke checks passed. Both temporary calendar friendship rows were removed after the check.

### Member experience engineering checkpoint

- The hosted `0091` roster walkthrough passed through the current Worker. A synthetic owner invited a member, confirmed removal in the browser, allowed rejoin, and sent a new invitation. The other member never saw owner controls and lost access and group-name visibility after removal. A fresh invitation restored access. The temporary group, membership, moderation, and friendship fixtures were removed.
- The next local candidate adds a signed-in member dashboard with time- and preference-based picks, a fresh suggestion action, goal reminders, quick logging, streaks, scheduled and shared plans, Trybe updates, and followed trainer activity. Account adds multiple goal management and an owner-only dated progress journal. Studio adds an active-client coaching composer for feedback, suggested goals, and workout and program recommendations. Recipients receive notes in a private Account inbox.
- The private journal covers weight, body measurements, strength, endurance, energy and non-scale notes. Coaching grants do not expose these records. The existing limited goal and workout-history coaching scopes are preserved. Per-goal metric assignments, progress photos, diastasis recti tracking, and new granular trainer consent scopes remain open.
- Read-only hosted preflight confirmed the existing Worker at 100%, isolated database through `0092`, absent `0093`–`0095` relations, scheduled job configuration, locked safety gates, and zero checkouts, private payments, earnings, recordings and PDF scans. No deployment or migration was performed in this checkpoint.

#### Pinned gate-off member candidate

Application commit `ff8a20db55c28411ed4c1a75c9643d1026ebe737`. Clean build and Wrangler dry run passed. Worker entrypoint SHA-256 is `7c458fe618ecf7684645cd1f6c8cc9353a5922052a53a091f03aa21dab9b5195`. The exact QA config SHA-256 remains `c4be042bd6eef62cf659964f24933e62f730261dd8dcc642cddee58af36dc9ca`.

| Ordered QA migration | SHA-256 |
| --- | --- |
| `0093_private_member_progress.sql` | `b16d51611c495e12a183d85945b47aab57c9eaf281cd49b95876e106dbb641e0` |
| `0094_coaching_feedback.sql` | `9f734a44ba3431c07dbffcd51eaa40c4d8da2afc2833c23ba00a7937eea8bf23` |
| `0095_private_fitness_goals.sql` | `c4a2ed92e6f87cea7e217962fd99a52a6069fd800ce87efe82613d03d0246d49` |

After distinct approval, repeat target, digest, schema, fixture, restricted gates and private-storage preflight against `tryumph-qa`, version `99167c8f-957e-400a-9fac-7990b7ae3b5f`, and Supabase project `nrnivekaxbmkkpvyuwyp` through `0092`. Apply `0093`–`0095` in order, then deploy this pinned application. These migrations add owner-scoped relations and functions. The prior Worker operates without them, and both revisions retain the protected PDF reviewer path and restricted gate configuration. If the candidate regresses, preserve the new privacy boundaries and seek approval for consequential recovery.

Run synthetic hosted dashboard, goal lifecycle, journal and Studio-to-member coaching journeys. Verify unrelated members, trainers without consent, admin direct access, blocked/ended coaching, and same-browser identity switches. Recheck the hosted migration ledger, version, cron, gated features, fixture cleanup, and unchanged financial, recording and scan counts. The approval excludes scanner activation, provider changes and paid testing.

Local verification passed 521 Vitest cases across 92 files, TypeScript, and isolated ordered PostgreSQL migration replay. [Remaining founder approvals and tests](FOUNDER_SETUP_CHECKLIST.md#current-remaining-approvals-and-controlled-tests)

Desktop and mobile Chromium passed the final signed-in journey with the synthetic local API fixture. Existing smoke cases passed on both viewports in the broader browser run. The initial signed-in run timed out while loading the synthetic session. Waiting for hydration stabilized the fixture, and the rerun exposed duplicate sibling keys in Account. The pinned application keeps one key at the signed-in Account boundary. Final desktop and mobile reruns passed without the duplicate-key warning.

#### Hosted member rollout evidence

- The approved hashes and target identities matched, and hosted preflight confirmed the prior Worker, schema through `0092`, private PDF storage, compatible review authorization and unchanged gate settings. Applied `0093` at `20261205133314`, `0094` at `20261205133321` and `0095` at `20261205133324` in QA before deploying the pinned artifact.
- Worker version `42a9c9d6-9c86-40c7-a9df-835f0b683d6b` serves 100% with tag `ff8a20db55c28411ed4c1a75c9643d1026ebe737`. The five-minute schedule and locked configuration matched after deployment.
- Desktop and mobile Chromium verified the member dashboard, goal create/complete/reopen/delete, private non-scale progress create/delete and cross-account feedback isolation. Trainer Studio sent a synthetic coaching note that appeared in the intended member's Account inbox. Test harness retries corrected a history selector that had matched the full text including the date and a redundant account navigation before mobile sign-out. Populated dashboard recommendation acceptance and other metric types still need hosted evidence.
- Authenticated rollback-only SQL independently denied direct goal and private journal access to an ungranted trainer and another member, and denied the journal and member inbox to an ordinary admin. The intended member received their coaching note.
- Cleaned up the synthetic coaching relationship, note, notice and test goal and journal rows. The post-check recorded zero coaching feedback, journal entries, goals, checkout and private payments, earnings, recordings and scans. Production and provider settings were untouched.

#### Next private progress and moderation candidate

Application commit `355f398774143f6d4b5be9d0163d884141ead451`. Clean build and Wrangler dry run passed. Worker entrypoint SHA-256 is `b1d1a76835e4dcfd182546b464318a68fe314dcb3c8139a39d38fde02baeacb0`. The QA configuration SHA-256 is `c4be042bd6eef62cf659964f24933e62f730261dd8dcc642cddee58af36dc9ca`. The new private photo flag is absent and evaluates to disabled. The existing configuration and five-minute schedule are preserved.

| Ordered migration | SHA-256 |
| --- | --- |
| `0096_private_progress_photos.sql` | `6928f3d0c468f8e49f8bb6496e7a05e8767603053f9350c88d63a525c0fa2754` |
| `0097_coaching_journal_consent.sql` | `ebe025e36d6687f03170424b7d57856a7f69025ef61ac43d48779aa5cca64902` |
| `0098_goal_metric_assignments.sql` | `a42a291d6379fe239f87c56afb0d3ed8207478fcdc2648bf48ef59482da297d4` |
| `0099_trybe_post_moderator_roles.sql` | `272478cdc92581b0b119c1a30b8464fad21a9455924a921d4fb0eaf06e01cf0e` |
| `0100_private_core_observations.sql` | `8ef789d8d38af5ab841728de8ef0814cf020fc84b9fd2f63f9927c6434d29962` |

After separate approval, repeat target, artifact, schema, private Storage, fixture and gate checks against Worker `tryumph-qa`, current version `42a9c9d6-9c86-40c7-a9df-835f0b683d6b`, and Supabase QA `nrnivekaxbmkkpvyuwyp` through `0095`. Read-only checks found the new bucket, relations, goal metric column and consent RPC absent from hosted QA. Apply `0096`–`0100` in order, then deploy the exact artifact. The previous Worker can read the existing roster fields with the extra response field and needs no new UI RPC. The earlier and candidate Workers retain the existing guarded PDF reviewer path. Preserve new database protections if recovery is needed, and seek approval for consequential recovery.

Run synthetic gate-off desktop and mobile tests for goal metric selection, private dated core observations and deletion, member consent and trainer read/revoke, and owner/delegate moderation with cross-group and protected admission denials. Verify the new private bucket's direct access denial and disabled gallery state. Any upload or viewing window requires separate approval for `MEMBER_PROGRESS_PHOTOS_ENABLED` with synthetic images only. Keep all existing financial, media, PDF, scanner and recording gates disabled. Recheck deployment, ledger, fixture cleanup and unchanged financial counters.

Protected Bunny unsigned playlist denial was rechecked at HTTP 403. Authorized Bunny playback and PDF delivery, Stripe Accounts v2 sandbox parity, and the second LiveKit attendance participant still require their controlled steps. [Founder checklist](FOUNDER_SETUP_CHECKLIST.md#current-remaining-approvals-and-controlled-tests)

The pinned application's full suite passed 530 tests across 94 files. TypeScript and isolated ordered PostgreSQL replay passed. A follow-up synthetic WebP upload test passed with the other three photo server tests after correcting a missing upload method in the test mock. That follow-up changes only tests and documentation above the application SHA.

#### Hosted privacy and moderation rollout evidence

- Preflight matched the pinned commit, entrypoint, exact QA configuration and five migration hashes. The isolated ledger ended at `0095`, the new objects were absent, and PDF storage and reviewer authorization remained protected. Applied `0096` at `20261205150238`, `0097` at `20261205150245`, `0098` at `20261205150248`, `0099` at `20261205150301`, and `0100` at `20261205150305`, in order before deployment.
- Worker version `92d77b73-65cd-4996-ba4e-ab5ff4edc314` serves 100% of QA with the approved tag `355f398774143f6d4b5be9d0163d884141ead451`. Postflight verified the five-minute schedule and existing disabled gates, including the absent private photo activation flag.
- Desktop and mobile Chromium passed goal metric assignment, reopening the editor with the saved selection, private diastasis recti observation creation and deletion, disabled photo gallery behavior and account viewport checks. A desktop Studio journey passed a member's explicit weight consent, trainer read and member revocation. The initial consent test used a synchronous checkbox assertion against an asynchronously refreshed control. The corrected click-and-response journey passed.
- Hosted authenticated rollback-only SQL passed scoped coaching read and audit, ungranted and revoked read denial, delegated pin and hide, owner restore, role revocation, outsider concealment and member-removal denial. The photo bucket rejected direct reads by anonymous, owner, unrelated member and ordinary admin roles. No photo bytes were uploaded. Full delegated moderation browser coverage and other coaching metric browser journeys remain open.
- Synthetic goal, journal, coaching relationship and audit fixtures were cleaned up. Postflight found zero goals, core observations, journal entries, coaching fixtures, post-moderator fixtures, photo objects, checkout, private payments, earnings, recordings or scans. The photo bucket is private. Production was untouched.
- Follow-on local regressions verify the disabled photo gallery stays closed across account changes and makes no upload, view or delete calls. All five focused gallery and photo server tests passed. [Independent provider approval packets](PROVIDER_ACCEPTANCE_APPROVALS.md)

#### Gate-off reconciliation candidate

Application commit `30d59321a19b09dd1e4e33238df2cf6425b00250`. The clean build and Wrangler dry run passed. Worker entrypoint SHA-256 is `962de98c9eb820b15f104ecaeeea9828a118b4fea076aca7aa8aae1d52fcc10e`. Rendered QA configuration SHA-256 is `9732faebd38ff16ba083dd64309dc9c644e6208bd8de83de203bcc5498643a16`.

| Ordered migration | SHA-256 |
| --- | --- |
| `0101_member_fitness_data_export.sql` | `4e2baa739dd99335efbd7a28d36ec81959b3e49f0f0dfc7802fdd14df3c7b673` |
| `0102_trybe_ownership_transfer.sql` | `e044674510223247def4b70e2e7fda926e669a80c982ac6a9cc80899d26c5829` |
| `0103_stripe_v2_account_observations.sql` | `723aa54eb55b233e2a4db31f490892d2e7838f47dacbec00ea29e5004f91aff7` |

Read-only preflight matched Worker `tryumph-qa`, active version `ba2e39c7-4d4d-4e21-b5e3-7e0b8d3282a7` at `7021b06`, and QA Supabase `nrnivekaxbmkkpvyuwyp` through `0100`. Two distinct signed attendance joins were recorded. Financial, recording and scan counts remained zero. The rendered configuration preserves the five-minute cron and disabled financial, media, PDF delivery, scan, recording and photo gates. The Stripe Accounts v2 journal is service-only and has no public endpoint or scheduled caller.

After approval of this exact packet, repeat all identities, digests, object and fixture checks, compatibility checks, existing private Storage and PDF reviewer protections, and locked configuration. Stop on drift. Apply `0101`–`0103` in order, then deploy the pinned Worker. These migrations add owner-scoped export, ownership transfer, and service-only observation objects. The current Worker does not depend on any of them. Preserve new database access protections and obtain approval for consequential recovery.

Run one synthetic roster batch across desktop and mobile. Verify member-only export contents and dismissal after account switching, private Trybe ownership invite and acceptance, old-owner and outsider denial, delegated moderator revocation, coaching consent and revocation, and the disabled photo gallery. Recheck attendee isolation, migration ledger, protected PDF authorization, cron, gates, cleanup and unchanged financial/provider counters. Photo comparisons and signed Stripe Accounts v2 deliveries require separate test authorization.

The full local suite passed 540 cases across 97 files, including 54 focused cases across 10 files. TypeScript, tracker regeneration and isolated migration replay passed. Hosted acceptance of this candidate is pending. [Acceptance batches](FOUNDER_SETUP_CHECKLIST.md#acceptance-batches)

#### Hosted reconciliation rollout evidence

- Rechecked the pinned application ancestry, entrypoint, rendered configuration, migration hashes, active Worker identity and SHA, and QA database ledger through `0100`. Verified the three new objects were absent, existing storage was private, the PDF review helper still required an independent admin and clean scan, and the single existing benign PDF fixture matched its documented name. The five-minute schedule and locked QA gates matched.
- Applied only `0101` at `20261205195242`, `0102` at `20261205195246`, and `0103` at `20261205195250` in the isolated QA project. Verified the export is unavailable to anonymous callers, ownership offers have RLS enabled, and authenticated users cannot select the Stripe v2 journal. Worker version `5767d0e0-f6f3-45ec-98af-ee852846d2dc` serves 100% of QA with tag `30d59321a19b09dd1e4e33238df2cf6425b00250`. Live bindings and cron matched the pinned configuration after deployment.
- Desktop and mobile Chromium downloaded only the signed-in member's synthetic fitness record, switched to an unrelated member in the same context, and verified the record did not appear in their export. A separate delayed-response browser check verified an in-flight export did not download after switching. Hosted authenticated SQL denied an unrelated trainer and admin the member export, denied trainer raw journal access, and rejected an invalid PDF reviewer path.
- Desktop and mobile Chromium verified explicit weight consent, scoped Studio read, revocation and subsequent denial. The private photo gallery stayed disabled on both viewports.
- Synthetic ownership testing verified offer, delegated pin, recipient acceptance, new-owner controls and former-owner denial, with the full journey passing on mobile. Desktop verified the offer and transfer, but navigation removed the inline success message before the assertion. A follow-up browser check verified the resulting role boundary, and a local toast fix preserves feedback across navigation for the next candidate. An outsider was denied the private room, post visibility, offer acceptance and foreign fitness export. Hosted SQL confirmed delegate removal and rejected a transfer to a member with two existing Trybes, preserving both owner and pending offer. The six local Trybe invitation and ownership tests and TypeScript passed after adding a cap regression.
- Cleanup verified zero synthetic groups, posts, offers, delegated roles, goals, journal entries, coaching relationships and access logs. Two signed attendance rows and the existing benign PDF fixture remained. Checkout, private payments, earnings, transfers, refunds, payouts, recordings, scan attestations, private photo objects and Stripe v2 observations remained at zero. Production and provider settings were unchanged.

#### Completion sprint gate-off candidate

Application commit `8927f9e1da05eabd8eceee13f50b9db8d4a4ebc2`. The clean archive build and Wrangler dry run passed. The Worker entrypoint SHA-256 is `70141e9f8b6593b1b7893c8bde6578ebf76cc1408db40a7f8b31b445dab58b90`. The rendered QA configuration SHA-256 is `9732faebd38ff16ba083dd64309dc9c644e6208bd8de83de203bcc5498643a16`. The full `dist` file manifest digest is `38cdb0c321731523aa859747a20b9fefd6a734e7594b20215f91bb31e6b82ace`, calculated from the archive root with `find dist -type f -print0 | LC_ALL=C sort -z | xargs -0 sha256sum | sha256sum`.

| Ordered migration | SHA-256 |
| --- | --- |
| `0104_creator_multi_trybe_publishing.sql` | `d69af2e4671c9764499eabe3f89ecc6b7d98df144d7fe6f31dbd29f9437488c9` |
| `0105_account_deletion_requests.sql` | `38a3f41101eac249bae8a5a3251dcd3887b5ad059483d9a56f5b3b41f0820f84` |

Read-only checks matched Worker `tryumph-qa` active version `5767d0e0-f6f3-45ec-98af-ee852846d2dc`, the unchanged rendered bindings and five-minute schedule, and isolated Supabase project `nrnivekaxbmkkpvyuwyp` through `0103`. The two new relations and new post column were absent. Program downloads and progress photo buckets remained private, two attendance records were present, and checkout, private payments, earnings, recordings and scans remained at zero.

After explicit approval, repeat identity, digest, ledger, storage, existing PDF reviewer guard, fixture, and locked-gate checks. Stop on drift. Apply `0104` then `0105` in the isolated QA database and deploy the pinned artifact with its exact SHA tag. Check deployment version, active traffic, cron and unchanged configuration. The current Worker does not rely on either migration. Migration `0104` preserves ordinary post creation and guards the new placement identity. Migration `0105` records requests only. Preserve the PDF and community authorization protections if recovery is needed and request approval before consequential recovery.

Run the gate-off synthetic acceptance batch on desktop and mobile.

- Publish a draft to multiple authorized Trybes in one action. Verify a foreign or revoked target is denied, public text requires confirmation, each placement has independent comments and reactions, and the aggregate feed never deduplicates across inaccessible audiences. Verify per-placement edits and clean up the exact fixtures.
- Confirm the Trybe ownership transfer success message persists after navigation. Verify delegated moderation and cross-role denial still work.
- Edit trainer workout guidance, verify the public workout remains held for independent review, and verify approved guidance renders. Check the affiliate disclosure appears beside applicable storefront links.
- Switch accounts in the Programs library and verify old private enrollments and late responses are absent. Confirm an empty library remains usable.
- Submit a synthetic account deletion request with explicit confirmation and verify the stable receipt, cross-account denial and fixture removal. Do not delete an account or private objects in this rollout.
- Verify `POST /api/public/webhooks/stripe/connect-v2` returns 404 with its opt-in absent and the existing Stripe snapshot routes still reject unsigned requests. No provider signing secret, endpoint activation, or paid test is part of this rollout.

Keep all previously disabled gates in place, including financial, automated transfers, scheduled Stripe recovery, public membership checkout, recording, protected media, private photos and scanning. Recheck fixture cleanup and baseline counts. [Separate provider scopes](PROVIDER_ACCEPTANCE_APPROVALS.md) · [Founder handoff](FOUNDER_SETUP_CHECKLIST.md#consolidated-completion-sprint-handoff)

The pinned application passed 558 local tests across 105 files, TypeScript and ordered isolated migration replay. Subsequent notification preference fixes and their focused regression are post-candidate work. QA still serves the preceding approved deployment.

#### Hosted completion rollout evidence

- Preflight matched the pinned Git ancestry, Worker entrypoint, configuration, full distribution manifest and both migration hashes. Supabase QA was at `0103`; the two new relations and post column were absent. Both private buckets and the existing independent PDF reviewer guard matched.
- Applied `0104` at `20261206011138` and `0105` at `20261206011144`. Worker `11e37a1c-2b3f-43ff-a816-5cb116b8e4ff` serves 100% of `tryumph-qa` with tag `8927f9e1da05eabd8eceee13f50b9db8d4a4ebc2`. Configuration and five-minute cron matched afterward. The dormant Stripe v2 route returned 404 and the two existing Snapshot routes returned 401 without signatures.
- Desktop and mobile Chromium verified draft, public confirmation, atomic two-target publication, foreign target denial, joined member visibility and outsider concealment. Mobile verified aggregate-feed deduplication. Authenticated rollback-only SQL verified independent reactions and comments, outsider denial and one-placement editing. Mobile verified the ownership success message survived navigation, delegated pinning worked, and former-owner capabilities were denied. Harness retries corrected readiness checks against an already-persisted deletion receipt and asynchronous Studio navigation.
- Desktop and mobile verified the owner’s program library and same-browser account isolation. A delayed private library fetch was discarded after switching. The synthetic deletion request accepted explicit confirmation and returned the same receipt on replay. Cross-account and anonymous authorization denied access. No synthetic or other account was deleted and no request fulfillment was attempted.
- A synthetic trainer edited workout guidance. Public video remained hidden during independent review and the private raw URL was denied. A separate synthetic reviewer previewed the clip and approved it. Guest desktop and mobile playback showed the updated guidance. The affiliate disclosure appeared beside the applicable listing and was absent from the independent product listing. External merchants were not contacted.
- Removed the exact synthetic groups, posts, program and enrollment, request, workout, storefront listings and the temporary workout fixture. Postflight found zero new publication or deletion requests and verified the synthetic requester account still exists. Two existing attendance rows and the known benign PDF remained. Financial, recording, photo and PDF scan counts remained at zero.

#### Scheduled publishing and notification candidate

Application commit `b86a55a0a7e809ce00a75e20da8b713f6fd3fef9`. Clean archive build and Wrangler dry run passed. Entrypoint SHA-256 is `d01bbeb68777c4e2c3b1a1cfe4fe96bb5be4047aa1949f2f61e941307a45e41b`. Rendered QA configuration SHA-256 is `9732faebd38ff16ba083dd64309dc9c644e6208bd8de83de203bcc5498643a16`. Sorted distribution manifest SHA-256 is `1c2c99f36f6c13880e94e939fbb38a9f4f93ca9f15b283903bf55a7328cc2345`.

| Ordered migration | SHA-256 |
| --- | --- |
| `0106_scheduled_creator_trybe_publications.sql` | `11fb5efd6d89aa71cc90716c83c238db6a7866df225035c302bcae374e25f6dc` |
| `0107_notification_quiet_hours.sql` | `e3d937bfaba1785604da70062632424803a9258749014d2492440328264526d2` |

Read-only checks found `tryumph-qa` serving Worker `11e37a1c-2b3f-43ff-a816-5cb116b8e4ff` with the original gate-off bindings and five-minute schedule. Isolated Supabase project `nrnivekaxbmkkpvyuwyp` remains through `0105`. The next scheduling RPC and quiet-hour columns are absent. The current Worker does not depend on the new objects.

After a new exact approval, repeat identities, digests, migration and fixture checks, private bucket and PDF reviewer checks, and the locked configuration. Stop on unexpected drift. Apply `0106` then `0107`, deploy the pinned artifact and verify the active version and unchanged gates and schedule.

Use existing synthetic accounts for desktop and mobile scheduling, date edits, cancel, member visibility and unauthorized-action regression. Run due execution through rollback-only QA SQL in a controlled fixture transaction. The attendance-only Worker bypasses routine maintenance. Verify notification preferences wait for loaded values, write only the chosen field and remain account-scoped. Exercise quiet-hour configuration and clearing, read-only inbox availability, DST and overnight boundaries without sending push or email. Verify the QA Contact sender flag stays absent and the sign-in and Contact routes stay available. Provider activation, paid scenarios and deletion fulfillment each require separate authorization. [Provider approval scopes](PROVIDER_ACCEPTANCE_APPROVALS.md)

#### Consolidated classroom and member notifications candidate

Application commit `08f6a9aa083b430b3706b7dddd933dd5d70bbff2` supersedes the scheduling-only review packet. The clean archive build and Wrangler dry run passed. Entrypoint SHA-256 is `f51ecb1c1a7933f156f0475e9363b55302d5f2e090bab90c66e0fc4d649925a6`. Rendered QA configuration SHA-256 is `9732faebd38ff16ba083dd64309dc9c644e6208bd8de83de203bcc5498643a16`. Sorted distribution manifest SHA-256 is `09a11186363d9e57d5082ddfb916679f1aea8f6048066b862f5969be2323b4a8`.

| Ordered migration | SHA-256 |
| --- | --- |
| `0106_scheduled_creator_trybe_publications.sql` | `11fb5efd6d89aa71cc90716c83c238db6a7866df225035c302bcae374e25f6dc` |
| `0107_notification_quiet_hours.sql` | `e3d937bfaba1785604da70062632424803a9258749014d2492440328264526d2` |
| `0108_live_classroom_text_chat.sql` | `918a046277207685513d2c76d974745e33e4395a76b275dc3acac0d44d7bf9c7` |
| `0109_optional_member_encouragement.sql` | `39848638c05e69dfdcb6b4fead23ec4e578166827886c859a24fb572ca2b54f0` |

The approved baseline remains Worker `11e37a1c-2b3f-43ff-a816-5cb116b8e4ff` serving `8927f9e`, the unchanged five-minute schedule and locked bindings, and isolated Supabase `nrnivekaxbmkkpvyuwyp` through `0105`. Read-only preflight found the scheduling and optional notice functions, classroom messages table and new preference columns absent. The prior Worker does not depend on the new fields or functions. The content report change extends its allowed target types while preserving existing reporting rules.

After approval of this exact packet, repeat target, SHA, digest, ledger, fixture, privacy and configuration checks. Stop on drift. Apply the four named migrations in numeric order and deploy only the pinned QA Worker. Verify its version tag, active traffic, gates, and storage and financial baselines afterward.

Run the prior packet’s gate-off acceptance batch. Add desktop and mobile tests for both independently default-off member inbox preferences, persisted settings and cross-account denial. Verify synthetic private inbox delivery and deduplication in rollback-only SQL using representative Monday and Thursday Chicago windows. Verify the chat option remains unavailable in the attendance-only room, ordinary chat table access is denied, and existing report and admission behavior is preserved. The full chat provider journey is a separate bounded scope. Keep all other provider and financial gates locked. [Provider approval scopes](PROVIDER_ACCEPTANCE_APPROVALS.md)

Exact-archive verification passed 574 tests across 112 files. TypeScript, ordered isolated replay, build and Wrangler dry run passed. An initial classroom test attempted to end a future fixture and was correctly rejected by the existing class guard. The final fixture exercises cancellation and verifies denial without altering that guard. Migration `0110` and its private workout workflow are later branch work and outside this approval packet.

##### Rollout attempt and observed hold

The pinned source ancestry, exact artifact hashes, Worker identity, locked bindings, schedule, migration baseline, private storage and PDF reviewer authorization matched. Repeated submissions of the first migration ended when the tool runtime disconnected. Subsequent read-only ledger and schema checks still showed `0105` as latest and the scheduling RPC absent. The Worker deployment and new hosted acceptance were held. Resume by repeating preflight and apply `0106` only after confirming the ledger still matches. Neither `0110` nor the reminder repair in `0111` is included in this approval.

After holding the rollout, read-only Chromium smoke retested seven routes at desktop and mobile widths on the preceding QA application. All 14 route and viewport checks passed. The post-candidate workout and reminder changes passed 18 combined focused tests, with additional desktop and mobile workout journeys using local synthetic fixtures. These results do not constitute acceptance of the undeployed candidate.

##### Hosted classroom and notification rollout

The renewed migration connection succeeded. QA applied only `0106` at `20261206111024`, `0107` at `20261206111035`, `0108` at `20261206111050`, and `0109` at `20261206111054`. Worker `c78707a9-0867-419e-b311-adc6e89d2b06` serves the approved tag `08f6a9aa083b430b3706b7dddd933dd5d70bbff2`. The rendered settings, restricted gates and five-minute cron matched. Postflight confirmed the `0110` workout column and `0111` delivery table absent.

- Desktop and mobile verified trainer scheduling, editing and cancellation, and verified separate member preference persistence and switching accounts. Rollback-only SQL verified due publication exactly once, concealment from outsiders, rejection of an outsider cancellation, Monday and Thursday private inbox notices, no duplicates, and chat table denial for authenticated users. Routine QA maintenance still bypasses these jobs. Chat is disabled by runtime configuration. No provider connection was opened to exercise classroom chat.
- Mobile surfaced stale opt-in values being rewritten by the quiet-hours save when both actions occurred in one session. Independent browser workflows passed. A post-candidate source fix stores and writes only the three quiet-hour fields, with a regression for save and clear. The approved Worker still has the combined-workflow defect pending a separately pinned fix rollout.
- Sign-in and Contact routes returned 200. Fourteen read-only desktop/mobile browser smoke checks passed. Removed the exact schedule and preference fixtures. Postflight found no test publications, preference rows, optional notices or chat rows. Two existing attendance records and the known benign PDF remained. Financial, recording, photo, and scan counts remained zero.

#### Quiet hours, private workout and push reliability candidate

Application commit `240f222d51b1adfc6b8ff4889b2cce60873e9120`. This pins the quiet-hours preference fix, the verified private workout follow-up, and per-device push delivery with the attendance-only QA hook closed.

| Artifact or ordered migration | SHA-256 |
| --- | --- |
| `dist/server/index.js` | `561642258ded02cfe31936aeb19acbede3657f578170c647507425d9e5a97f6d` |
| `dist/server/wrangler.qa-review.json` | `9732faebd38ff16ba083dd64309dc9c644e6208bd8de83de203bcc5498643a16` |
| Sorted `dist` file manifest | `90f599a4bd7f92931cd15977c116b3d456dce6d36bf2b31fedf388926e2ffa89` |
| `0110_manual_workout_details.sql` | `0f001721f4870b08d8e1e7ead8574474f5870d3b2526f8edf27c238466177f23` |
| `0111_live_push_reminder_deliveries.sql` | `541d4db31df84fd44960bfd4d25af7381f469d03ce257b92699804fe25c68de9` |

The clean archive build, Wrangler dry run, TypeScript, ordered migration replay, and full regression suite passed. The suite ran **582 tests across 114 files**. Prior local desktop and mobile browser checks verified workout entry, lost-acknowledgment retry, reload, edit, parsed JSON export, and deletion. Local mocked provider and isolated database tests verified reminder leases, per-device success preservation, retry and stale endpoint handling.

Read-only preflight matched QA Worker `tryumph-qa` version `c78707a9-0867-419e-b311-adc6e89d2b06` at `08f6a9a`, the five-minute cron and unchanged locked bindings. Supabase QA `nrnivekaxbmkkpvyuwyp` remains through `0109`. New workout columns and delivery table were absent, no unsent push reminders were present, both private buckets remained private, two signed attendance rows remained, and checkout, earnings, recording and scan counts were zero.

After explicit approval, repeat the target, version, ledger, artifact and configuration checks, confirm exact private Storage and PDF reviewer protections, and stop on unexpected drift. Apply `0110` then `0111` to isolated QA, then deploy only the pinned artifact and verify the active version and SHA tag. The preceding Worker needs neither new schema. Keep attendance isolation, existing restricted gates, the scheduler and provider settings unchanged. No real push, email, payment, recording or provider activation is part of this packet.

- In desktop and mobile Chromium with existing synthetic accounts, toggle weekly opt-ins, save and clear quiet hours in the same session, reload, and confirm opt-ins are preserved. Check account switching and private inbox visibility.
- Exercise private workout entry with optional details, editing, pagination, JSON export, owner deletion of the exact synthetic workout record, and outsider denial. Regress the earlier export and private coach-consent boundaries. Preserve synthetic accounts.
- Verify the push compatibility hook rejects attendance-only QA requests before dispatch. Use isolated rollback-only SQL to check service-only claim and finish, retry cutoff, successful device preservation, invalid delivery denial and stale lease denial. Use synthetic endpoint placeholders and no network delivery. Keep VAPID and real provider acceptance separately scoped.
- Remove the exact synthetic test records and recheck financial, photo, recording, attendance, scan, private storage and schedule baselines. If recovery is needed, preserve the ledger and access protections and obtain approval before consequential changes.

##### Hosted workout and reminder rollout

Preflight matched the pinned entrypoint, configuration, distribution manifest, migration hashes, Worker identity, private buckets and PDF review restriction. QA applied `0110` at `20261206130958` and `0111` at `20261206131002`. Worker `a951ba65-5b76-4fb3-8bfa-7ae1f766eb5d` serves the exact tag `240f222d51b1adfc6b8ff4889b2cce60873e9120`. Live bindings and cron remained unchanged. The attendance-only push hook returned 404.

- Desktop and mobile verified that the weekly opt-ins survive quiet-hour save and clear, reload, and account switching. Both viewports verified private workout insertion under a simulated lost acknowledgment, retry using the original row ID, edit after reload, parsed JSON export, unrelated-account denial, and owner deletion. A separate hosted browser check verified pagination in both directions.
- Rollback-only QA SQL verified scoped coaching access and revocation. Workout titles remained visible only through the granted scope and the private notes stayed outside that projection. Additional rollback-only SQL verified per-device reminder claim and finish, invalid result and stale lease rejection, retry cutoff, and preservation of a successful device. The first reminder fixture trainer lacked payout eligibility, and the existing class guard rejected the setup. Retested with an eligible existing synthetic trainer without changing credentials or payout state.
- Owner UI removed the six exact pagination rows. The retried cleanup prompt removed the one synthetic notification preference row. Postflight showed no synthetic workout, preference or delivery rows, no unsent reminders, two existing attendance records and one existing benign PDF. Both buckets remained private. Financial, recording, photo and scan counts were zero. No provider received a test delivery.

#### Trainer-only recording and discovery candidate

Application commit `8962bbf9441485ac7d8cf22957baca97194548c6`. This candidate has no new migrations. The clean archive build and Wrangler dry run passed.

| Artifact | SHA-256 |
| --- | --- |
| `dist/server/index.js` | `a3235ef92da356c9ed34d3e7eda66a67a399083853189f64b153287d6d59193b` |
| `dist/server/wrangler.qa-review.json` | `9732faebd38ff16ba083dd64309dc9c644e6208bd8de83de203bcc5498643a16` |
| Sorted `dist` file manifest | `8e9dd5f49351071010914913e760de06c1815b206d90afe092c187cdb35552c1` |

Read-only preflight found `tryumph-qa` active at `a951ba65-5b76-4fb3-8bfa-7ae1f766eb5d`, with locked bindings and the five-minute schedule matching the prior packet. QA Supabase `nrnivekaxbmkkpvyuwyp` remains through `0111`. Recording, checkout, private payment, earnings and scan counts were zero. Two signed attendance records and both private buckets were present.

After approval, repeat the target, baseline SHA, artifact digests, locked gates, schema ledger, private buckets, fixture counts and PDF reviewer checks. Stop on drift. Deploy only the exact pinned Worker, then verify version tag, active traffic, schedule and unchanged gates. No database migration is part of this candidate.

- Verify Programs search, access, category and goal filters on desktop and mobile, including clear-all, focus reset, catalog failure/retry using a synthetic error, and continued private library isolation.
- Verify reaction add/remove for a joined member and implicit owner, accessible pressed state, rapid-click handling, and outsider denial. Remove any synthetic reaction fixtures.
- Verify the recording action fails closed on the attendance-only QA Worker before opening a provider connection. Mock tests verify authorized trainer identity and presence, exact participant capture, active reuse, output constraints, and denial of composite, foreign, stale and unconfirmed output. No recording, Egress, provider configuration, real push, email or financial transaction is authorized by this packet.
- Recheck restricted gates and fixture counts. Actual trainer track inclusion and member track exclusion require the separate recording window, including a scoped synthetic classroom and private output. [Provider acceptance scope](PROVIDER_ACCEPTANCE_APPROVALS.md#trainer-only-recording-verification-after-a-gate-off-code-rollout)

Before any rollout of this candidate, existing hosted QA passed all 14 public route/viewport checks. Additional desktop and mobile synthetic sign-in checks passed member denial of Studio and Admin, verified-trainer Studio access and Admin denial, and program discovery search, access and category filters. These results cover the active `240f222` Worker. Candidate-specific clear/reset and reaction checks remain pending.

Exact-archive verification passed 595 tests across 116 files and TypeScript. Ordered migration replay passed with the same unchanged migration tree. Sixteen focused capture and import tests passed after adapting the start call to the SDK's participant output argument shape. No external recording provider was invoked.

**Hosted acceptance completed December 6.** Cloudflare reports 100% QA traffic on Worker version `39888267-0a3e-4fea-9c53-c404fdde01d9`, tagged `8962bbf9441485ac7d8cf22957baca97194548c6`. Preflight matched all three pinned digests, the previous QA tag, locked bindings, schedule and Supabase target. The migration ledger stayed at `0111`. The rollout occurred once.

- Desktop and mobile passed Programs search, access, category and focus filters, clear-all, focus reset, synthetic catalog failure and retry, and private enrollment isolation after account switching.
- Desktop and mobile passed implicit-owner and joined-member reaction add/remove and accessible pressed state. Two immediate clicks issued one insert. A private Trybe outsider was denied the view and the direct insert returned HTTP 403.
- The authenticated recording action returned “Recording disabled for QA attendance” on both viewports. Actual provider recording and track inspection still require the separate approval.
- Exact synthetic fixture checks returned zero remaining posts, reactions, groups, memberships, programs, editions and enrollments after cleanup. Checkout, private payments, earnings, recordings, PDF scans and push deliveries were zero. Attendance stayed at two, one benign PDF remained, both private buckets were present, and the independent PDF reviewer authorization matched preflight. Worker gates and five-minute cron matched after rollout.

#### Trybe profiles, verified reviews and deletion case review candidate

Approval is required for this gate-off candidate. Application commit `1458e6c9357cc621ccaf756b5c5350ed1820f556`. The clean archive build, Wrangler dry run, TypeScript, isolated ordered migration replay and 603 tests across 119 files passed.

| File or artifact | SHA-256 |
| --- | --- |
| `migrations/0112_trybe_profile_and_sharing.sql` | `cb9df42116e11144cd935f1ab03abee8f2be01305d8dc2bf4b74c857d64fadc5` |
| `migrations/0113_verified_trainer_reviews.sql` | `c1b869fa8751ff3cc3cfe1e2489a280a67ee50459bbb054213a706e4c1f9b5b0` |
| `migrations/0114_account_deletion_review_queue.sql` | `132aeacba658ec68d18b62a15989f022a4f4de9beb893b2f3852a972a683f62d` |
| `dist/server/index.js` | `8daa96585f734023ae809de5cd3db70619dbce55582b57718aae86e558d6bfad` |
| `dist/server/wrangler.qa-review.json` | `9732faebd38ff16ba083dd64309dc9c644e6208bd8de83de203bcc5498643a16` |
| Sorted `dist` file manifest | `d079fccb25904d161cf3780f78309fa131baff098a1358c124f045b0b3b4161b` |

1. Repeat the pinned target, configuration, gate, reviewer, fixture, artifact and migration checks. Expect Worker version `39888267-0a3e-4fea-9c53-c404fdde01d9` on `tryumph-qa` and database `nrnivekaxbmkkpvyuwyp` through `0111`. Check for conflicting objects and confirm a bounded deletion request backfill. Stop on drift.
2. Apply only `0112` through `0114`, in order, and verify the ledger and existing reviewer boundaries. Deploy the pinned Worker with the matching gate-off configuration and exact commit tag. Verify active version, 100% traffic, five-minute cron and locked bindings.
3. Test bundled cover and rules edit, member and outsider visibility, friend share and open, block denial, approval retention and invitation-only denial. Test verified trainer reviews with synthetic attendance only, nonparticipant denial, duplicate submission, authorized trainer replies, reporting and admin moderation on desktop and mobile.
4. Verify member intake replay, own receipt, cross-account denial, founder-only queue, review/hold transitions and minimized output. Repeat the existing access checks and clean up only exact synthetic fixtures. No account deletion, session changes or provider activity is authorized.
5. Recovery must retain reviewer protections, applied migrations and review privilege revocation. Stop on a regression and request approval for a compatible forward repair or rollback.

**Rollout completed December 6.** The pinned commit, migration, configuration, and full artifact hashes matched. Prior Worker version and gates matched. QA had no existing deletion requests to backfill and no conflicting objects. Applied and inspected `0112`, `0113` and `0114` in order on `nrnivekaxbmkkpvyuwyp`. RLS is enabled on the new profile and deletion case tables. Browser roles lack raw review and case access. The independent PDF reviewer rule matched the previous version.

Cloudflare serves the exact tagged commit `1458e6c9357cc621ccaf756b5c5350ed1820f556` on `tryumph-qa`, Worker version `9cfdd7dd-819d-43d8-af7a-08b80525fe68`, with 100% traffic and the five-minute cron. Locked stage configuration remained byte-for-byte equal to the packet. Anonymous route and overflow checks passed across seven public and role-gated routes at widths of 390 and 1280 pixels.

#### Member dashboard program suggestions follow-up

Application commit `3e2a63b1092c6e08bf2b790287b15652d092f245` introduces goal-matched suggestions from recent published free programs. The catalog request sends no member goals or health data. All 604 local tests across 119 files, TypeScript, build and Wrangler dry run passed. There are no new migrations. Deployment requires separate approval and must follow completion of the current acceptance and cleanup.

Before requesting rollout, rebuild from the exact commit and compare the entrypoint and sorted distribution digests against the reviewed artifact. The locally built Worker entrypoint digest is `cb55861af8c78f16cd60c13bb2b32ea575f15479f0f0181853dfc09df673d25c` and the sorted manifest digest is `08f835427edb06f1f52424c1e7cd5cf8d7bd3d5dfdaaa661f5aa72c7adccad38`. The rendered configuration digest is `9732faebd38ff16ba083dd64309dc9c644e6208bd8de83de203bcc5498643a16`.

Hosted acceptance must verify matching and nonmatching free programs, private and paid exclusions, retry after a controlled catalog failure, and immediate account-switch isolation on desktop and mobile. Check that member goal labels never appear in the catalog request. Keep all restricted gates disabled.

- **Trybe profiles and sharing.** Desktop and mobile verified cover/rules save and display, sharing and receipt, and retained approval requirements. Hosted rollback-only SQL verified joined-member reads, cover/rules removal, blocked recipient denial and invitation-only share denial. The initial mobile harness checked image visibility before refresh completed. A visible-image wait passed on retry.
- **Trainer reviews.** Hosted QA persisted a verified synthetic review through historical delivered private-session attendance, a trainer reply and a report. Hosted rollback-only admin checks hid and restored the reported review through the public read path. Full live and subscriber provenance and admin browser acceptance remain open. Exact synthetic review, report and participation records returned to zero.
- **Deletion case review.** Desktop member request/replay, foreign and direct access denial, founder start and hold, minimized queue and owner status passed. The case ledger also showed the resume transition. Exact case, receipt and audit fixture counts returned to zero, and the synthetic account still exists. No destructive fulfillment or session revocation was exercised.

**Dashboard rollout and acceptance completed December 6.** The retained distribution matched the pinned entrypoint, configuration and full manifest digests. A same-path rebuild matched all executable and configuration files and differed in generated `sourcesContent` for one image asset source map. The exact retained distribution was deployed. QA Worker version `67480059-ba04-429f-a08b-d5e5ea3ff67c` serves the approved `3e2a63b1092c6e08bf2b790287b15652d092f245` tag at 100% traffic. The five-minute cron and disabled gates matched preflight. The database ledger remained at `0114`.

Desktop and mobile tested real isolated QA catalog rows for free strength, free endurance, paid strength and unpublished strength. Browser-only synthetic preferences selected strength or endurance without writing preference changes. Each account displayed only its matching free fixture. Simulated HTTP 503 displayed an error and Retry recovered. The same catalog URL parameters were observed across accounts without preference or health data. On mobile the harness switched the local signed-in account in the same browser context after a sign-out locator timeout. All four programs and their editions were removed and financial order counts remained zero.

#### On-demand workout catalog recovery follow-up

Application commit `fbe14d9fa43ac66c46b54ab0cb4d2732796d6dda`. No migrations. The On Demand catalog has inline request recovery and a clear-all control for temporary workout filters. The change also normalizes optional member goals at the dashboard boundary. TypeScript, focused desktop and mobile browser tests, clean build and Wrangler dry run passed.

| Artifact | SHA-256 |
| --- | --- |
| `dist/server/index.js` | `5b69fee2f15b1cae44d4a3a22db7c207c222d2aff12a0d33df70f0b11fc81929` |
| `dist/server/wrangler.qa-review.json` | `9732faebd38ff16ba083dd64309dc9c644e6208bd8de83de203bcc5498643a16` |
| Sorted `dist` file manifest | `f5881b0dfa79f887e04c38cf5ab208ec85616105b825d012df6fed9d1c6bdfcd` |

Any rollout requires separate approval. Expected baseline is QA version `67480059-ba04-429f-a08b-d5e5ea3ff67c`, tag `3e2a63b`, and schema ledger `0114`. Repeat digests, target, disabled gates, cron and PDF reviewer checks. Deploy the exact retained distribution with no migrations. Verify desktop and mobile error recovery, temporary filter reset, stable saved member preferences, cancellation of replaced catalog queries and independent Programs navigation. Recheck existing private suggestion and provider gate boundaries.

#### Consolidated community references, education and trainer analytics

Approval applies only to commit `81c8674844dfe14a1df546af4f95e432b0881840` and the ordered migrations below. Includes the earlier undeployed workout discovery recovery and analytics account-switch fixes.

| Artifact | SHA-256 |
| --- | --- |
| `migrations/0115_trybe_content_references.sql` | `8e8c286978b43d20506d85a0ab64f9e724b97281b0640a8f8cd75c4c5029cbd1` |
| `migrations/0116_storefront_clicks.sql` | `df94387d5bcdb75a8adfea4806738f48d1fdb414a00b8906fb7695c89a245f65` |
| `migrations/0117_member_education_workflow.sql` | `02ffc2e8ec39bc621cb42c3effb824d147d40d17e735b5c66b465f769e9a53d3` |
| `migrations/0118_creator_unique_workout_viewers.sql` | `dfafac17e49562b3ccd599417f8ee0065a6b180e9d3590489ce1ab5b75e64192` |
| `dist/server/index.js` | `12815301d59ecc5cb667cb3ad19c34eb2faacc7ac0aeb14c16ffe659f4fd4c1c` |
| `dist/server/wrangler.qa-review.json` | `9732faebd38ff16ba083dd64309dc9c644e6208bd8de83de203bcc5498643a16` |
| Sorted `dist` file manifest | `1c4cd4bcaec175135b947e6e219b93f4df6b86227d5a220f61e201dd39664251` |

1. Repeat target and digest checks. Expect `tryumph-qa` version `67480059-ba04-429f-a08b-d5e5ea3ff67c` tagged `3e2a63b` and Supabase `nrnivekaxbmkkpvyuwyp` through `0114`, 100% QA traffic, a five-minute cron and byte-matching gate-off config. Check that the new post fields, click aggregate, education tables and metrics RPC are absent. Check both private buckets and independent PDF reviewer authorization. Expect existing QA attendance at two and no payment, earnings, recording or scan activity. Stop on drift.
2. After explicit approval, apply the four migrations in order and verify each ledger entry, RLS and grants before deploying the retained pinned artifact. Preserve disabled gates, existing provider bindings and schedule. Verify active Worker tag and 100% traffic. On any rollout regression stop and obtain approval for a compatible application recovery. Preserve applied schema and security protections.
3. On desktop and mobile, exercise workout catalog failure/retry and filter reset, program suggestions, date boundaries, and trainer analytics account-switch isolation. Verify Trybe attachment previews as author, member and outsider, with public workout, approved program and public class examples. Verify that opening a reference grants no entitlement, money movement, attendance or booking.
4. Test storefront tracking through an intercepted benign synthetic outbound link, then verify owner scope and absence of visitor identities. Reported clicks exclude guests and are not sales. Use seeded synthetic local-equivalent playback records to verify repeated views, cohort suppression, sampled watch percentage and cross-trainer denial. Actual provider playback requires its separate window.
5. Exercise the synthetic education review lifecycle with an exact qualification fixture only when included in the rollout approval. The packet includes no real educational publication. Verify editor, independent qualified reviewer, separate publisher, member-only read and revoked qualification. Clean exact synthetic records and recheck all safety counters.

Read-only preflight matched the expected Worker, schema ledger, tables, private buckets, reviewer rule, cron and restricted gates. TypeScript, ordered migration replay, clean archive build, Wrangler dry run and eight local desktop/mobile browser cases passed. The browser checks covered workout discovery and anonymous Studio/Admin denial.

The exact candidate's full local regression suite passed **616 tests across 123 files**. Post-candidate discovery metadata changes, including migration `0119`, are outside this approval packet.

**Rollout completed.** QA serves exact tag `81c8674844dfe14a1df546af4f95e432b0881840` on Worker version `219924b4-5bc6-465e-907d-93810525db98` at 100% traffic. The four migrations were individually applied and checked in order. Postflight confirmed `0118` and absence of the `0119` no-jumping tag. Production and restricted bindings remained unchanged.

- Hosted desktop and mobile verified catalog error/retry, filter reset, local-date report endpoints and trainer report account switching. Seven public routes passed on both viewports.
- A rollback-only hosted transaction exercised author/member/outsider boundaries for workout, paid program and public live references. Shared references did not create a booking, program enrollment or order. Browser attachment previews across the three roles remain open.
- Hosted desktop and mobile each clicked one benign storefront fixture. The harness blocked the seller hostname, and the exact aggregate contained two clicks without visitor rows. Rollback-only checks confirmed cross-trainer denial and owner aggregation. Cleanup restored the storefront item and click counts to zero.
- Rollback-only analytics verified distinct viewers, small-cohort suppression, a 50% sampled watch aggregate and foreign trainer isolation. Actual provider checkpoint acceptance remains separate.
- Rollback-only synthetic education verified the independent qualification, refusal of author self-review and reviewer self-publication, editor publication to the member read path, and immediate removal from that read path after qualification revocation. No education account, qualification, article or audit fixture persisted. Browser review desk acceptance remains open.
- Safety postflight found no synthetic posts or users and zero checkout, private payment, earnings, recording, scan or push delivery rows. Existing QA attendance remained at two.

#### Consolidated live discovery, body-area filters and private workout totals

Application commit `aeacb860fb09b6c6314ccf882ca65fb7671383ae`. This consolidates the undeployed no-jumping tag and live-class date/search controls with explicit body-area tags, private manual workout totals and the shared reduced-motion treatment.

| Artifact | SHA-256 |
| --- | --- |
| `migrations/0119_no_jumping_discovery.sql` | `7fbaedd075152d78f6ce565973196d7ab14a6ba960b686a8a7f1b59019c9fa3e` |
| `migrations/0120_body_area_discovery.sql` | `08c2aac162a02026b4bfc7515500ff8cca32a673d07a0a6083cbdb468049ba45` |
| `migrations/0121_private_workout_summaries.sql` | `3d4a5055c3734c83a8fa4ad81b60a2e57139e89a46f433436cc27da42d75ebb5` |
| `dist/server/index.js` | `3a30fa1585d9aec70bf5b2b30180dadc87720832dee880559fd4791869889109` |
| `dist/server/wrangler.qa-review.json` | `9732faebd38ff16ba083dd64309dc9c644e6208bd8de83de203bcc5498643a16` |
| Sorted `dist` file manifest | `02307f34ccb94d969fae88edb34290bed9bada1916cbe2d759efcfe97ece8542` |

1. Confirm the prior QA-only Worker `219924b4-5bc6-465e-907d-93810525db98` tagged `81c8674`, 100% active traffic, byte-matching config, five-minute cron, restricted gates, and QA Supabase `nrnivekaxbmkkpvyuwyp` through `0118`. Verify no new tag/constraint/function conflicts, expected ledger counts, both private buckets and independent PDF review protection. Verify every digest before any change and stop on drift.
2. After explicit approval, apply the exact three migrations in order. Verify new discovery rows, unchanged authorization, private summary invoker rights and no anonymous execute grant. Deploy only the retained application distribution and verify the active tag, traffic, schedule and locked bindings.
3. On desktop and mobile verify live directory search and local date boundaries without booking. Verify explicit no-jumping and body-area selection and matching using synthetic approved metadata. Low-impact and free text must not grant these explicit tags. Regress public Trybe reference links and discovery reset.
4. Verify manual workout totals on desktop and mobile. Check dated and legacy entries, future exclusion, create/edit/delete refresh and outsider denial. Confirm reduced-motion preference and keyboard usability. Clean exact fixtures and repeat safety counts. No actual provider activation, education publication, push/email or financial action is covered.

**Approved rollout completed December 7.** QA serves `aeacb860fb09b6c6314ccf882ca65fb7671383ae` at Worker version `4f533335-029a-475c-8f2b-4278312e73d5`. The retained hashes and active gate-off bindings matched preflight. Applied and verified only `0119`, `0120` and `0121`. Confirmed 100% traffic, five-minute cron and the pinned tag. The exact candidate passed 619 local tests across 123 files and ten local desktop/mobile browser checks.

- Hosted desktop and mobile passed local-day boundaries in catalog requests, live search/date reset, no-jumping and body-area controls, reduced motion, and workout create/edit/delete with totals refresh.
- Hosted rollback-only SQL verified that approved catalog tags require explicit metadata, last-7-day/last-30-day/all-time date buckets, future exclusion, legacy date handling and cross-account isolation. The trainer editor browser save and complete rendered catalog matching matrix remain open.
- Postflight found zero current rollout workout fixtures. Checkout, private payments, earnings, recording, scans and push counts remained zero and prior QA attendance stayed at two. Production and restricted provider bindings remained unchanged.

**Recovered previous browser acceptance and cleanup.** The prior hosted Trybe harness posted captioned workout, program and live references as owner, opened all three destinations as a joined member, and denied the anonymous visitor to the invitation-only feed. Bare-link-only posting did not insert a record. The education desk passed desktop editor submission, mobile independent reviewer approval, unqualified denial, separate editor publication of the inert synthetic item, member read and withdrawal. Exact cleanup verified zero remaining synthetic attachment group, education article and education qualification. Browser verification on additional roles/viewports remains scoped to the recorded evidence.

#### Consolidated Trybe, member biography, and trainer reporting candidate

Application commit `15367b898b63348c5c7a81c137420ccd1c9d2dda`. The candidate includes trainer attendance and bookings, private owner announcements in independent and trainer Trybes, opt-in biographies shared with reciprocal friends, aggregate Trybe participation, approximate signed-in trainer profile visits, and the protected in-program PDF viewer. The PDF-delivery gate stays disabled.

The exact candidate passed 636 automated tests across 131 files, 22 local desktop and mobile Chromium tests, TypeScript, ordered migration replay, a clean archive build and the Wrangler dry run. The dry run used the byte-matched prior QA configuration.

| File or artifact | SHA-256 |
| --- | --- |
| `migrations/0122_creator_session_summary.sql` | `bcf5fe328f5a0e8afea7f3dc3b8d636145d9917e93e52676ffdba46b9752a13f` |
| `migrations/0123_trybe_owner_announcements.sql` | `91a6d0061dbb752fa1431d62943f1cfb1eeb26a3964d9d495a667cd4f13e8681` |
| `migrations/0124_member_biography.sql` | `bfe1572bbfde14ec4e2a833955af5e6569d378bbd7761b5048a24dd5cfd0b1d1` |
| `migrations/0125_creator_trybe_engagement.sql` | `c214c877297913f7d62dea52af12ccb7c5fb3bbfe1eccc3ef74edbf8e67bac97` |
| `migrations/0126_trainer_profile_visits.sql` | `7589d489263ebc2804e6e293484120d33f135cb1c2c5faaf049f0c0467120fad` |
| `dist/server/index.js` | `ce66f2af5f5eac048ccc3067ece95b5ca7c6e7219e544f911d43701ba29a8e91` |
| `dist/server/wrangler.qa-review.json` | `9732faebd38ff16ba083dd64309dc9c644e6208bd8de83de203bcc5498643a16` |
| Sorted `dist` file manifest | `f0f2f22e06773abb3a9e38d9dcec18babfbc80b251e0cea818e5c165ce13d29f` |
| Retained `tryumph-qa-15367b8-dist.tar.gz` | `d69a861ee93848f7ffa1a35f54e894f3271f359585c20e4708b039ff82d1c38a` |

Verify the manifest from the extracted archive root using `find dist -type f -print0 | LC_ALL=C sort -z | xargs -0 sha256sum | sha256sum`.

1. Verify prior QA identity before any mutation. Expect Worker `tryumph-qa` version `4f533335-029a-475c-8f2b-4278312e73d5` tagged `aeacb860fb09b6c6314ccf882ca65fb7671383ae` at 100% traffic, a five-minute cron, and QA Supabase `nrnivekaxbmkkpvyuwyp` through `0121`. Verify digests, gate-off bindings, private Storage policies, independent PDF reviewer authorization, fixture markers and financial, recording, scan and delivery baselines. Verify the five migrations have never applied and the new objects and analytics wrapper suffix do not exist. Stop on unexpected drift.
2. Only after approval, apply `0122_creator_session_summary`, `0123_trybe_owner_announcements`, `0124_member_biography`, `0125_creator_trybe_engagement`, and `0126_trainer_profile_visits` in order and verify the ledger after each. Check anonymous denial, write restrictions and biography table RLS. Migration `0125` retains the existing metrics RPC signature and payload and adds three aggregate fields. The previous app does not call the new biography or session summary RPCs. Keep the independent PDF reviewer protection and request approval before any consequential recovery.
3. Deploy the retained artifact to `tryumph-qa` using the exact rendered config and tag. Verify full traffic, SHA, gates and schedule again. Use marked synthetic fixtures on desktop and mobile. Test independent and verified trainer owner announcements and admitted member visibility. Verify nonowner mutation denial, outsider read denial, ordinary post behavior and no delivery writes.
4. Test biography creation with sharing off, explicit sharing to one accepted friend, account switching, block and friendship revocation, and removal. Verify no direct select as authenticated, no anonymous RPC access, and no disclosure to an outsider or trainer without an accepted friendship. Repeat existing protected Trybe and private workout isolation checks.
5. Verify scoped session and Trybe analytics with two synthetic trainer accounts. Cover duplicate paid/member live access, attendance and cancellation counts, distinct current booking and verified delivery states, restricted small cohorts, and rounded eligible aggregates. Confirm the renamed metrics helper is inaccessible to authenticated clients. Check approximate signed-in profile visits, owner-only reporting, small-total suppression, and that no visitor identifiers are stored. Verify the PDF gate refuses asset issuance for both an entitled account and an outsider. Inline display and the attachment response with a scanned fixture require separate bounded approval.
6. Remove only the batch's exact synthetic records, verify cleanup by marker and ID, and repeat safety counts. Preserve payment, transfers, Stripe recovery, recording, restricted media, and real push/email restrictions. No provider changes are authorized by this packet.

From the verified extracted artifact root, the application deployment command after the approved migration checks is:

```bash
npx wrangler deploy --config dist/server/wrangler.qa-review.json --keep-vars \
  --tag 15367b898b63348c5c7a81c137420ccd1c9d2dda
```

**Approved rollout completed December 7.** The retained archive, manifest, entrypoint, configuration and five migration digests matched. Preflight confirmed the QA-only Worker, the previous pinned tag at 100% traffic, the five-minute cron, the private Storage policies, independent PDF reviewer authorization, and database ledger `0121` with no pending candidate objects. All five migrations applied in order to `nrnivekaxbmkkpvyuwyp`, with the ledger checked after each migration. Both new private tables have RLS with raw access denied to browser roles. Anonymous RPC access and authenticated access to the renamed analytics helper are denied. The announcement trigger is enabled.

QA version `12f2d133-81d1-4e40-be47-556b2c8dc101` serves the exact approved `15367b898b63348c5c7a81c137420ccd1c9d2dda` tag at 100% traffic. Postflight confirmed a byte-matching rendered config and the unchanged five-minute schedule.

- Desktop and mobile biography verified private default, save and reload, explicit opt-in, A/B account-switch isolation, and removal. Hosted rollback-only SQL confirmed reciprocal friend access, unilateral and outsider denial, block and friendship revocation, and removal. The transaction left zero synthetic accounts.
- Hosted rollback-only analytics SQL confirmed 22 registrations and verified attendances across two distinct classes, deduplication of the overlapping access paths, one class cancellation and a rounded repeat cohort of ten. Private bookings reported two booked, one delivered, one cancelled, and one refunded. The unrelated trainer had no matching records and a member was denied. Trybe reporting rounded 11 eligible contributors, comments, and ballots to ten, excluded hidden content, and preserved the existing payload. Thirteen eligible signed-in profile visits reported ten, excluded self-views, withheld small/empty results and stored no visitor identifiers. Fixture readback returned zero.
- Entitled desktop View and Download and outsider mobile direct requests returned the closed PDF gate with no signed URL. The entitled member remained on the program page and the outsider had no guide controls. Inline PDF rendering with a scanned asset remains outside this gate-off acceptance.
- Desktop and mobile verified standalone and eligible trainer owner announcements, member visibility and authenticated outsider denial. The mobile role checks were completed in a fresh context after a sign-out selector timed out. Four synthetic announcements had members-only scope and no related notifications.
- The desktop Trybes friend view hid the private biography and displayed it after explicit opt-in. Studio rendered the new reports for two synthetic trainers. Desktop and mobile workout regressions passed after a desktop totals retry.
- Final readback found zero batch friendship, announcement, Trybe, program, asset, enrollment, biography and workout fixtures. Checkout, private payments, earnings, recordings, scans and push deliveries stayed at zero. Existing QA attendance stayed at two.
