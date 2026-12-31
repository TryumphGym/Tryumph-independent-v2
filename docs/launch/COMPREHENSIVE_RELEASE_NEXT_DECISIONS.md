# Comprehensive release decisions and evidence

The comprehensive target is 815 implemented, 815 hosted-verified and 815 release-ready. Evidence before this candidate rollout was 793, 84 and zero respectively. The current tracker records acceptance after deployment. Free-first remains a contingency. The Wallet hold and all other restricted deployment and provider controls are unaffected by this batch.

## Verified engineering

- The local `POST /api/public/webhooks/ads/live-sponsor` accepts timestamped, signed, strict receipts and writes the existing service-only reconciliation ledger. The database binds the receipt to eligible delivery and trainer opt-in, handles retries and corrections, and reports the approved 50/50 split after actual fees. The inbound gate, single source identifier and independent signing credential are `LIVE_SPONSOR_RECEIPTS_ENABLED`, `LIVE_SPONSOR_RECEIPT_SOURCE` and `LIVE_SPONSOR_RECEIPT_SECRET`. This is a Tryumph receipt interface. A provider or approved gateway must substantiate the reported amounts, sign the raw JSON body with its own scoped key and agree to the revision and evidence semantics. Existing on-demand settlement still uses its own endpoint and signing key. The compiled local Worker returned 404 on closed sponsor ingress and 503 on the existing ad endpoint without credentials.
- Hosted QA verified the service-only sponsor boundary, private receipt rows and denied direct Spotlight approval. The ledger, trainer earnings and recording counts were zero. The reusable synthetic [safety workflow](../../scripts/qa/verify-safety-workflow.sql) passed admin escalation, private-case denial, actor auditing and cleanup. Local receipt acceptance and hosted permission metadata carry different evidence.
- Paid Spotlight checkout, fulfillment and fee/refund reconciliation still require actual commercial terms. Deletion fulfillment still requires the approved data-class disposition and access-revocation policy. These requirements and gated journeys remain open in the comprehensive tracker.

## Founder actions and cost limits

Use the [numbered founder decision packet](FOUNDER_DECISION_PACKET.md) for current choices and dashboard instructions.

| Decision | Recommendation and what it unlocks | Maximum newly authorized cost |
| --- | --- | ---: |
| Production export access | Supply an existing production export under the encrypted handoff below, or arrange the approved private credential entry for the read-only export. Authorization for the read and isolated rehearsal is already recorded. This unlocks an actual production restore and exact reviewed app, SQL, configuration and recovery pins. | $0 |
| Gate-off QA build | Review the exact QA artifact and configuration before deploying the new receipt endpoint with its gate closed. This unlocks hosted endpoint rejection and canonical QA regression tests. | $0 |
| Synthetic provider windows | Confirm existing balances and expiry. Approve separate capped windows for Bunny upload/playback and PDF, LiveKit attendance and trainer-only recording, and Stripe sandbox including Accounts v2. Use named synthetic fixtures and the exact provider packets. Keep automatic transfers off. | $0 each, stop before any spend |
| Sponsorship and paid Spotlight | Name the signed receipt source and approve attributable fees, revision policy, revenue recognition, refund and reversal handling. For Spotlight, approve sale price, inventory, scheduling, cancellation and refund terms. Preserve 50/50 live sponsorship net attribution and 100% net Spotlight allocation to Tryumph. This unlocks provider integration and paid Spotlight workflow implementation and tests. | $0 for bounded tests. Any commercial charge requires a separate quote and approval. |
| Qualified reviews | Name an independent reviewer for goal guidance, approve trainer insurance terms with qualified advice, and approve deletion, retention, lawful holds and verified data disposal with privacy counsel. This unlocks real guidance publication, insurance enforcement and deletion fulfillment. | $0 from existing capacity only. Outside review requires a quote. |
| Central merchandise | The explicit deferral covers centralized retail, while trainer storefront links are separate. To make centralized retail a completed requirement, approve a merchant or merchant-of-record model, eligible sellers and goods, catalog owner, fulfillment, tax, returns, disputes and support. Then implement and verify the gated commerce and reconcile the existing deferred row through a founder-approved specification decision. | $0 for review. Commercial services or live transactions require a separate approval. |

[Bounded provider windows](PROVIDER_ACCEPTANCE_APPROVALS.md) · [External reviews and detailed acceptance](FOUNDER_EXTERNAL_ACCEPTANCE.md) · [Approved policy direction](FOUNDER_DECISIONS.md)

## Production recovery handoff

1. In Supabase, open the **Tryumph production** project `ptdoswinanmsldyefsjs` and its **Connect** panel. Use Direct or Session pooler, with the host shown there. Use an existing authorized database export credential and a production-only Storage server credential. Do not rotate or transmit credentials through chat. Do not create new capacity. If an existing downloadable backup and private-object export is available, it can be used through the same secure handoff.
2. The production recovery target now holds a production-specific certificate and an owner-only private key. A synthetic authenticated encryption round trip passed. The certificate expires January 14, 2027 at 01:04:52 UTC. The SHA-256 fingerprint is `309a6829026f1e778da9f50fb784a25b5ce294575a9ebf1845e2d7fee0185b52`. Obtain only the public certificate from the recovery workspace and compare this fingerprint. The private key stays in the isolated recovery target. On a private Unix terminal with Python 3.11+, PostgreSQL 17 clients and OpenSSL, create an owner-only directory and run the [exporter](../../scripts/export-production-recovery.py) from this checkout. Replace the host, certificate path and verified included byte allowance. Cap download bytes below the available no-cost egress allowance.

   ```sh
   install -d -m 700 /absolute/private/tryumph-production-handoff
   python3 scripts/export-production-recovery.py \
     --host PRODUCTION_CONNECT_HOST \
     --recipient-certificate /absolute/private/verified-production-recipient.pem \
     --max-object-bytes VERIFIED_INCLUDED_BYTES \
     --output /absolute/private/tryumph-production-handoff/tryumph-production.cms
   ```

3. Enter the existing credentials at the hidden prompts. The exporter pins the production project, checks the 23-row ledger and eight private objects against the reviewed baseline, enforces TLS and read-only database connections, verifies object lengths, checks for metadata drift and encrypts the dump, objects and checksum manifest. The dump includes the hosted internal application schema and records the installed extensions for isolated restore compatibility. Transfer only the encrypted CMS file through the approved private channel. If the baseline drifts, a capability is unavailable or included capacity is insufficient, stop.
4. Restore only into the existing isolated, socket-only local PostgreSQL runner. Compare archive and object checksums, migration ledger, record counts and financial references. Check private storage owner and outsider access. Rehearse the production catalog delta and Worker/PDF recovery boundary. The previous synthetic restore and source-only migrations do not establish recoverability of the production data. Production release remains conditional on an isolated restore of the actual export, review of the precise deployment artifacts and explicit release approval.

[Production release runbook and pinning criteria](PRODUCTION_RELEASE_APPROVAL_DRAFT.md)

## Exact gate-off QA candidate

| Pin | Value |
| --- | --- |
| Application | `87611538e79bc79b4dddac98f8b6f4ac5ee4f1be` |
| QA archive SHA-256 | `55672dec6839254ee28fb1947ebdcf9df05a0481c426966a1066dfd8af05c23f` |
| Worker entrypoint SHA-256 | `c25684ce1d375fc89eb4791651fad8471451447c28f936e778fa9f63b469c734` |
| QA runtime configuration SHA-256 | `760e26f5f8d29f644048fb30a2bb3d06d3ff3cbe189c55d23c7fa965650bc60c` |
| Target | Worker `tryumph-qa` and Supabase `nrnivekaxbmkkpvyuwyp`, zero migrations |
| Validation | QA-bound build and Wrangler dry run passed. The archived runtime configuration matches the previous approved QA configuration byte-for-byte. |

This candidate includes the Wallet checkout hold UI and the closed sponsor receipt endpoint. The local recovery exporter changes do not affect the Worker.

> I approve deployment of application `87611538e79bc79b4dddac98f8b6f4ac5ee4f1be` and the exact archive and runtime configuration above to existing Worker `tryumph-qa` with zero migrations. Recheck that the running QA version, target database, queue and cron state and disabled gates match the reviewed baseline. Keep all provider gates closed, preserve the collection hold, and run the Wallet hold, signed-out and synthetic role smoke tests and the closed sponsor endpoint probe. Stop on drift or cost. This approval covers no provider activation or production change.
