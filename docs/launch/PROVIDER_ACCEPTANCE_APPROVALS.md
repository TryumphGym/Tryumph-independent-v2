# Separate QA provider acceptance approvals

Use the existing `tryumph-qa` Worker and QA Supabase project `nrnivekaxbmkkpvyuwyp`. Each packet is independent. Before any activation, capture the exact Worker version, QA resource identities, flag values, private data and financial counts. Stop on drift, unexpected cost, missing isolation or an unexpected write. End each approved window by restoring the agreed gate-off baseline and checking the relevant audit and ledger records. Share evidence without credentials, signed URLs, content bytes or member data.

## Exact preflight and evidence

| Check | Record before an approved window | Evidence after the window |
| --- | --- | --- |
| Worker and database | Exact active QA Worker version and Git tag, 100% traffic assignment, QA project reference, latest applied migration and applicable private bucket, queue or fixture. Compare all gate values with the pinned candidate. | Binding names and verified gate values, unchanged target and schedule, restored gates, permitted fixture cleanup and counts. |
| Spending and provider access | Current trial or startup-credit balance and actual expiration, scoped existing resource, expected test duration and one accountable operator. Keep Auto Recharge and paid upgrades disabled. Bunny’s December 4 baseline was $50 before the short clip. HopStart remains unconfirmed. | Usage or credit balance after the test, with any unavailable metric explicit. Stop if remaining allowance, cost or the target cannot be verified. |
| Stripe test-mode isolation | Existing sandbox and matching QA build key and Worker key modes, applicable destination type, exact permitted synthetic buyer/trainer and one case amount or nonfinancial action. Confirm the public membership, automated transfer and scheduled Stripe recovery gates are closed. | Synthetic event IDs and status, merchant or destination identity without credentials, and the exact differences in payment, entitlement, refund, transfer, and bank-payout state. Record a provider receipt separately from mailbox delivery. |
| Scheduler and rollback | Approved action and rollback authority, prior Worker version, safe forward recovery for private-storage or schema boundaries, exact eligible job and QA isolation. | Distinguish a registered five-minute trigger from executed jobs. The attendance-only QA Worker returns before routine maintenance. Rollback-only SQL can establish a due-job function’s behavior, while a Worker scheduler run remains separate. Preserve verified financial journal evidence and existing privacy controls. |

The approved gate-off rollout serving `8927f9e` already verified HTTP 404 on the dormant Stripe v2 route, HTTP 401 on both unsigned Snapshot routes, and baseline ledger and fixture counts after cleanup. Repeat those checks only when the reviewed Worker or configuration changes. [Hosted gate-off evidence](QA_INTEGRATED_CANDIDATE.md#hosted-completion-rollout-evidence)

## LiveKit attendance only

Two distinct signed joins in the fixed QA room are verified. The controlled member and Trainer B joined in separate runs. Simultaneous presence and reconnect are still open. Use those existing accounts in separate normal browser profiles, join the [QA attendance room](https://tryumph-qa.mackenzie-anne-ryan.workers.dev/qa-attendance) briefly together, then reconnect one participant once. Keep cameras and microphones disabled. No flag change or recording is needed. QA verifies presence overlap and the same two unique ledger rows afterward. [Attendance runbook](LIVEKIT_QA_ATTENDANCE.md)

## Protected Bunny playback

Approval covers a temporary QA-only `BUNNY_PROGRAM_MEDIA_VERIFIED=true` window on the existing private test library `831745`. Confirm the trial balance and expiry before the window and keep automatic recharge off. Use the existing short synthetic fixture. Confirm unsigned playlist, segment and direct MP4 denial, authorized player startup, outsider denial, and token expiration. Restore the flag to false and confirm protected playback is closed. No video upload, production library changes, recording or additional spend. [Provider configuration](CONFIGURATION.md)

Previous QA checks returned HTTP 403 for the unsigned HLS playlist and direct MP4. The unsigned embed returned HTTP 200 with a player-level 403 screen. Count those as separate observations. The remaining pass requires an unsigned media segment to fail, authorized playback to start and advance, and the issued credential to fail after expiry. Record the HTTP status, player outcome, trial balance before and after, and restored media gate. Keep signed links out of evidence. [Earlier QA observations](QA_INTEGRATED_CANDIDATE.md)

## Private PDF scanning and delivery

Approval covers one benign synthetic versioned PDF in the QA private bucket, the trusted scanner run, its exact-byte attestation, and independent reviewer validation. Confirm fresh official scanner definitions and a trusted runner before opening the file. Verify owner and outsider boundaries, unscanned/stale hold, and one clean attestation. If separately included in the approval, temporarily enable only `PROGRAM_DOWNLOADS_VERIFIED` to test an authorized synthetic entitlement, private viewing and downloading, anonymous and unrelated denial, and expired access. Restore the flag to false and clean up only the registered fixture. Keep native checkout and all financial gates off. [Scanner procedure](PDF_QUARANTINE_RUNBOOK.md)

## Stripe Accounts v2 sandbox parity

Approval covers one new synthetic sandbox recipient and its Stripe-hosted setup, using the exact documented and SDK-supported Account Link schema. First compare retrieval of the previously linked synthetic account through supported v1 and v2 read calls. Verify test-mode context, current capabilities and stable account IDs. Hosted thin-event acceptance needs a reviewed endpoint, durable journal wiring and a dedicated QA signing secret. Preserve both existing Snapshot destinations. No live-mode changes, payment confirmations, transfers, payouts or scheduled replay. [Accounts v2 plan](STRIPE_ACCOUNTS_V2_PLAN.md)

The candidate source route and durable journal are ready for the gate-off smoke test. Before enabling it, verify `POST /api/public/webhooks/stripe/connect-v2` returns 404 and the existing Snapshot destinations still reject unsigned requests. Under the separate opt-in, verify an exact mapped account against the candidate journal, including a repeated delivery and the distinct-secret and event-type holds. The pinned Endive SDK and public Account Link example differ on `configurations`. Capture the sandbox outcome for the SDK-supported request and stop on incompatibility. Compare existing trainer readiness, receipts, earnings, transfers and payouts with the starting counts. [Route and journal requirements](STRIPE_ACCOUNTS_V2_PLAN.md#gate-off-route-candidate)

## Stripe payment and attendance sandbox

Authorize a separate fixed QA-only scenario list, test amounts, synthetic actors and time window once the candidate is pinned. Cover unpaid and paid confirmation, attendance triggers, reversals and refunds, creator splits, failed and duplicated events, membership cap and cleanup. Require verified QA room and test credentials before any payment-enabled attendance. Keep automated transfers and scheduled recovery off. Any simulated manual transfer, refund, or payout scenario must be named explicitly. Public membership checkout and all production payment operations remain closed. [Stripe acceptance checklist](STRIPE_SANDBOX_CHECKLIST.md)

**Engineering prerequisite for recurring billing.** The public membership switch and database commerce flag both gate the current checkout handlers. An authenticated, fixture-specific QA path is still needed to exercise recurring billing without opening public checkout. The LiveKit sandbox payment-room guard also requires the public membership flag to remain false. Verify these paths use separate bounded cases. Wallet and private checkout can create Stripe test-mode sessions with the installed sandbox key. Keep their sessions and synthetic customer mutations inside the approved scope.

| Case | Required evidence |
| --- | --- |
| Wallet and live drop-in | Confirm one approved `$5` sandbox top-up creates one token. Capture balances after browsing, reserve, cancel, or failed join before verifying one debit on successful provider-confirmed admission. Reconnect once and replay the event. Match transaction fee and trainer allocation from the same receipt. |
| Private session | On the approved synthetic `$20` booking, verify a `$5` deposit, locked media after one participant, and the `$15` balance only once both eligible participants are present. Include approved authentication/failure and refund cases. Record trainer earnings only after the existing fulfillment rule is met. |
| Three membership tiers | After the fixture-specific route is available, confirm frozen checkout revisions and pricing for each tier, paid renewal, failed and recovered payment, end-of-period cancellation, payment-method update and benefit expiry. Verify 90/10 without live access and 80/20 with live access from recognized fees. Drive the 31st and 32nd limits using synthetic admission fixture history rather than 32 charges. |
| Program purchases and enrollment | Use the nine existing access/format combinations. Verify free and membership-exclusive enrollment without a standalone charge. For each approved paid format, reconcile the provider receipt to the exact edition and 90/10 allocation. Verify repurchasing/replaying does not duplicate access and check that refund and renewal expiry remove only the affected entitlement. |
| Financial recovery | For each authorized simulation, capture provider object state, journal result, idempotency key scope and ledger totals before and after. Verify any specifically approved manual transfer and reversal against the transfer ledger independently of bank payout status. Scheduled recovery and automated transfers remain off. |

Pin the logical LiveKit payment room, the permitted synthetic identities and UTC deadline for each applicable case. `LIVEKIT_QA_SANDBOX_PAYMENTS`, `LIVEKIT_QA_SANDBOX_ROOM` and `LIVEKIT_QA_SANDBOX_UNTIL` scope a maximum one-hour window to the exact QA project and provider namespace. Keep the attendance-only protection on. Record actual charge attempt counts, including failures, retries and renewals, against the approved nominal test limit. Compare receipts, journal rows, entitlement state and payout categories without attaching cards, links or raw payloads. [Sandbox approval limits](JANUARY_1_COMPLETION_PLAN.md#exact-sandbox-approval-batch)

## Recording and private playback

Approval covers one short synthetic QA recording only after the QA-only private bucket and restricted Egress credentials are identified and a free allowance is confirmed. Pin the room, accepted identities, exact recording switch, queue and destination before activation. Confirm inability to record the private coaching path, signed Egress lifecycle, authorized QA import, unauthorized playback denial and fixture cleanup. Pause if any resource or cost remains unverified. [Recording bindings](CONFIGURATION.md)

The current QA isolation path rejects recording start and import. Its webhook branch ignores Egress events. Prepare a reviewed, time-limited QA-only recording path before requesting activation. The production-path start currently uses room-composite Egress and can adopt the first active job for the room. Require trainer-identity-scoped capture and resume only a matching trusted output before enabling recording. The future test must exercise trainer-only audio and video with a synthetic member present, invalid or late Egress events, signed provider completion, and one authorized import into independent review. Keep the recording path disabled in the existing attendance-only room.

## Contact support and recognized advertising

Supabase SMTP signup confirmation and password recovery passed through the controlled QA inbox. The separate Contact candidate supports the verified QA domain when explicitly enabled on `tryumph-qa` and the isolated QA database. After a separate approval, set `CONTACT_QA_SENDER_ENABLED=true`, `CONTACT_FROM_EMAIL=no-reply@qa-mail.tryumphgym.com` and a sending-scoped QA `RESEND_API_KEY` for one synthetic contact message. Confirm recipient, provider acceptance and mailbox arrival, a verifiable idempotent delivery receipt and no automatic refund. Restore the prior bindings after the test. [Contact configuration](RESEND_SETUP.md)

Advertising acceptance requires a separately approved synthetic signed settlement on a designated approved water-break fixture. Compare gross, actual fee, duplicate event ID and trainer earning once. Prove browser impressions and unmarked breaks cannot create trainer revenue. Community ad receipts remain separate and 100% Tryumph. Paid Spotlight stays blocked on its commercial terms and explicit activation approval, with the current draft-only surface available for nonfinancial QA. [Approved compensation rules](MASTER_PRODUCT_REQUIREMENTS.md#27-financial-rules-and-compensation)

## Private progress photos

Approve one synthetic QA owner, one unrelated member, one ordinary admin, two benign images and a short `MEMBER_PROGRESS_PHOTOS_ENABLED=true` window on the existing private `member-progress-photos` bucket. Verify owner upload and viewing, side-by-side comparison, anonymous and other-role denial, account-switch isolation and owner deletion. Remove both synthetic objects and their metadata. Restore the flag to false and verify the bucket remains private. Keep direct Storage policies intact and keep any photo-sharing approval separate until access and revocation are ready.

## Live classroom text chat

The current candidate keeps `LIVE_CLASS_CHAT_ENABLED` absent and disables chat in the attendance-only QA path. Before seeking activation approval, prepare an isolated community classroom harness with exact member and verified host identities and a no-cost limit. Preserve private-room, recording and attendance-only exclusions. The hosted test must cover verified presence, admission, send or retry, mute or block boundary as applicable, host pause and hide, private safety report evidence, session end, and cleanup without video, recording, settlement or raw LiveKit data grants. Keep the chat gate off until an exact harness and window are separately approved.

### Trainer-only recording verification after a gate-off code rollout

Use the pinned trainer-participant capture implementation only after a separately approved, isolated LiveKit recording harness exists. The harness must identify one synthetic authorized trainer, one synthetic observer, one private output destination and the exact time window. Before sending a recording request, verify permitted provider capacity and the denied member and private-room paths. Verify the returned participant request, room, identity and expected MP4 bucket, endpoint and object key. Check that no extra outputs or screen-share capture appear. Inspect synthetic output to verify both trainer tracks and the absence of member audio and video. Exercise matching active reuse and rejection of a composite, mismatched identity or unexpected output. Verify reviewed import and private playback, then clean up exact fixtures and restore the prior gates. TypeScript and mocked SDK tests do not establish provider result shape or track exclusion in actual output.

## Backup and restore drill

Approve a disposable, independently verified restore target and confirm its available allowance before any restore. Use the current QA migration ledger and a backup containing synthetic records only. The private Storage backup must include object bytes as well as metadata. Replay into the disposable target, compare the migration ledger and fixture checksums, verify owner access and anonymous and unrelated-member denial, and confirm the active QA database was never used as the restore target. Clean up the exact restored fixtures under the reviewed scope. Generate ordered migration checksums, private object SHA-256 checksums and byte lengths, and a stable digest of the synthetic financial records on both sides. Keep those inventories private. The offline comparator verifies the supplied manifests without connecting to either project or printing object keys.

```sh
node scripts/verify-qa-restore.ts /absolute/path/qa-manifest.json /absolute/path/restore-manifest.json APPROVED_QA_REF APPROVED_DISPOSABLE_REF
```

Each manifest uses `scope` (`qa` or `disposable`), `projectRef`, `syntheticOnly`, `migrations` (ordered `version` and `sha256`), `objects` (`bucket`, `key`, `private`, `bytes`, `sha256`), and `financialDigest`. The target includes `authorization` with observed `ownerAllowed`, `anonymousDenied` and `unrelatedMemberDenied`. The comparator checks evidence consistency. The operator still needs to establish actual backup provenance, calculate digests from restored bytes and run the three access probes. A daily schedule requires an approved capacity and expiry policy.

The isolated PostgreSQL regression restores private rows and checks RLS and bucket privacy. It provides no evidence about hosted Storage object restoration.

## Interrupted recording allocation

If Bunny may have accepted an allocation but the corresponding asset ID was not saved, the import stops before allocating another video. Leave this hold in place while reviewing the provider under separate approval. Verify the recording, trainer, destination library and exact Bunny asset. A confirmed match may be attached through a reviewed repair so the existing import can resume; any retry that allocates a new asset requires evidence that the prior attempt created none. Keep the asset private and require the normal independent review before playback.
