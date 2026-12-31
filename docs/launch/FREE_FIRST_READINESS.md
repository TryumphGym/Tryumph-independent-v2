# Free-first launch readiness

**Evidence readiness is 48 of 277 requirements (17.3%). Technical and operational release are on hold.**

This proposed release includes adult registration, private account controls, moderated Trybes and messaging, basic trainer onboarding and discovery, and approved free workouts. It requires independent trainer review and verified public playback. The full product scope still applies. “Post-launch enhancement” means outside this proposed release profile and requires founder confirmation before changing the approved launch scope.

## Inventory and denominator

| Classification | Requirements |
| --- | ---: |
| Mandatory for free-first | 270 |
| Required for gated functionality | 326 |
| Post-launch enhancement | 201 |
| External dependency | 18 |
| **Total** | **815** |

The denominator is 270 mandatory rows and seven external dependencies that block free-first. Those seven cover Bunny and protected playback, direct CDN denial, backup and restore, compatible rollback, an accountable account deletion workflow, and applicable policy review. Each row appears in one classification. The [row-level scope](FREE_FIRST_REQUIREMENT_SCOPE.tsv) flags inclusion explicitly. Safeguards that apply while a feature is closed remain in scope.

The numerator requires both implementation and full hosted evidence in the canonical [feature tracker](FEATURE_COMPLETION_TRACKER.md). Partial evidence does not count. The stricter comprehensive requirement still governs rows that span free and gated features. Scope or evidence changes regenerate both views. The free-first subset has 270 implemented, 48 with implemented and hosted evidence, and zero release-ready. The percentage measures verified requirement coverage. A failed launch blocker holds release regardless of the score.

## Evidence and critical path

| Gate | Evidence and outstanding closure |
| --- | --- |
| Production recovery and release pins | Read-only production inspection reconfirmed PostgreSQL 17.12, 23 migration records, eight private objects and six private buckets, and the ledger through 0078. Verified the owner-only local recovery area and a native synthetic dump/restore through a permission-0700 Unix socket, with TCP disabled. An existing authenticated export path is required. The connector exposes SQL and metadata, and the dashboard requires sign-in. Actual production database and object bytes have not been copied or restored. After receipt, verify row and financial invariants, object integrity and access controls, rehearse the migration and recovery order on that copy, then pin the actual artifact and bindings. |
| Free workout publication and delivery | Hosted rollback-only test verified pending workout concealment, trainer review denial, independent approval, public discovery and rejection withdrawal. No media bytes were uploaded. Complete one bounded QA workout upload and publish, real guest playback advancement, and raw denial for pending, rejected and private objects. |
| Safe release profile | The QA collection hold is already active. The current hosted Wallet still advertises paid actions. The local Wallet change derives visibility from the server hold and keeps owner history. Four desktop and mobile Chromium scenarios passed under the hold and four passed under ordinary settings. Remaining public live, booking, programs and creator calls to action and their direct routes need acceptance of the final gate matrix. Verify outstanding provider-owned payment obligations separately. |
| Registration, account security and accessibility | Prior hosted email confirmation, recovery, role navigation, invalid Auth enrollment denial and same-browser account switch count for their rows. Close final configuration verification, supported OAuth linking if offered, privileged-account protection and assistive-device acceptance. |
| Trainer and community administration | Hosted synthetic verification exercised independent admin credential review and auditing, CPR without AED denial, both credentials for eligibility, rejection revocation, and a separate workout review. Earlier owner removal and readmission, messaging isolation and blocking evidence was reconciled. Complete actual private credential submission and review, populated moderation and support queues, incident ownership and account-access/deletion handling under the reviewed policy. |
| Production go/no-go | After the above, pin the exact artifact, ordered migration manifest, bindings, hold settings and recovery artifact. Review the precise public scope and obtain production approval before changes or public traffic. |

The prior rehearsal emits 157 ordered sources after checkpoint 0078. The source-only production proposal replayed 234 total files and emitted 154 post-0078 entries, excluding the three QA-only fixture migrations. It verified that the fixture relations were absent, that PDF review stayed service-only, and that database commerce remained closed. Its manifest SHA-256 is `1cbaec44b38d1d2cdf9abd8070617662ad6e666e6367a586c619624ef4b6249e`. Generate it with `node --experimental-strip-types scripts/rehearse-production-migrations.ts --without-qa-fixtures`. Production data and catalog reconciliation still determine the deployable set. [Production recovery and approval packet](PRODUCTION_RELEASE_APPROVAL_DRAFT.md)

## Consolidated founder inputs

1. Provide the existing production backup and all eight private objects as an encrypted handoff through approved secure storage, or provide an authorized read-only export credential through secure environment bindings. Keep connection credentials, dumps and private objects out of chat and GitHub. The already-authorized scope remains production reads and isolated local restoration.
2. Provide current Bunny library availability, credit balance and expiry, and approve the bounded single synthetic workout upload, review and playback window once capacity is verified. LiveKit credit confirmation and recording or Stripe testing can follow as separate gated-product acceptance. The available account evidence does not establish current Bunny or LiveKit balances.
3. Confirm applicable policy and incident ownership and approve the final free-first public feature list after verification. Keep paid collection and other restricted features closed. Production deployment remains a separate exact approval.

[Provider approval scopes](PROVIDER_ACCEPTANCE_APPROVALS.md) · [Comprehensive tracker](FEATURE_COMPLETION_TRACKER.md)
