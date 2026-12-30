# Production release approval draft

**Hold.** This packet records the release review inputs. Complete the production-specific pins and recovery evidence before requesting deployment approval. Scope remains the full approved product. Provider activation and any free-first contingency require the founder's explicit decision.

## Confirmed production baseline

| Item | Read-only evidence |
| --- | --- |
| Supabase | `ptdoswinanmsldyefsjs`, PostgreSQL 17.12, 23 provider ledger rows, last recorded source `0078_creator_membership_tier_drafts` |
| Private Storage | Six private buckets hold eight private objects. Production lacks the independent PDF-review RPC. A database backup alone does not cover these objects. |
| Cloudflare | `tryumph-independent-v2`, deployment `5d093879-b1b8-41fd-aeb4-3f08ef8130a8`, version `56047fe2-0991-4840-8440-a533bf96ae0d`, 100% traffic. An application SHA for this version remains unverified. |
| Candidate source | QA now runs the reviewed startup repair `f3c7f1c` through migration `0238`. The 14 named gate-off acceptance cases and one supplemental account-switch test passed. Production needs its own built artifact, settings and migration manifest. [QA evidence](QA_PRELAUNCH_FORWARD_REVIEW.md#december-30-execution-and-hosted-verification) |

## Complete before the approval request

1. Attach the completed QA matrix and remaining provider checks. Use the existing bounded QA approval packets for paid and private flows, signed video and PDF delivery, recording and communications. Record the outcome of the outstanding privacy, publishing, insurance and commercial decisions before opening their gates.
2. Reconcile the production catalog and grants to the candidate and identify the exact missing SQL with hashes. Trace the active Worker source. Verify a recoverable production database export and all eight private objects in an isolated target. Rehearse the ordered change and chosen recovery there. Preserve the compatible Worker-before-`0084` PDF transition and review all authentication and payout cutovers separately.
3. Build against the verified production origin and public keys. Record artifact and configuration SHA-256 digests, the exact settings and queue/schedule diff, and safe point-in-time rollback or forward recovery. Confirm zero additional cost or obtain separate spending approval before proceeding.
4. Attach the exact named-role desktop/mobile acceptance checks. Require correct target identity, expected denied-access responses, zero unintended charges or provider work, and a clear stop/incident path.

## Single approval after all checks pass

Fill the bracketed pins and attach their evidence before requesting approval. The existing QA approval and backup waiver apply only to QA.

> I approve the production release of [exact application SHA and archive digest] using [ordered migration manifest and digest] on Worker `tryumph-independent-v2` and database `ptdoswinanmsldyefsjs`. Use [exact configuration digest and reviewed launch gates] and [named acceptance batch]. Before any write, verify [database and private-object recovery evidence] and [compatible recovery artifact and recovery authority]. Stop on a discrepancy, failed safety check or any cost. This approval covers only the stated launch gates and named acceptance actions.

[Production runbook](PRODUCTION_RELEASE_RUNBOOK.md) · [Provider acceptance approval scopes](PROVIDER_ACCEPTANCE_APPROVALS.md) · [Founder decisions](CONSOLIDATED_FOUNDER_DECISIONS.md)

## Source rehearsal and next approval boundary

The read-only production reconfirmation found the same 23 ledger records and endpoint at `0078`. The [source rehearsal](../../scripts/rehearse-production-migrations.ts) extracts exact SQL from `f3c7f1c970ff272d15237873af0218abe2e3c2e0`. It replayed 237 files in isolated PostgreSQL, checked the `0078` private bucket baseline, verified service-only independent review at `0084` and confirmed both database commerce gates stayed closed. It emitted 157 ordered post-`0078` source entries with individual hashes. The generated report SHA-256 is `6f91a9db12bec886d09b3e5af4dd5d63482af3e258e43c06f3a4fdaf0210c566`.

```sh
node --experimental-strip-types scripts/rehearse-production-migrations.ts > production-source-rehearsal.json
```

This is a source inventory. Reconcile it against the actual restored production catalog, including historic consolidated entries, the verified unrecorded `0077` change, and QA-specific service-only fixture migrations such as `0082`, `0237` and `0238`. The current no-cost local runner can exercise PostgreSQL and earlier isolated Auth and Storage probes. Recovery still requires a protected production logical export and the eight private objects, sanitized invariant reports, an isolated restore, Worker source provenance and a production-specific artifact and settings pin. The active Worker version remains unsuitable as a presumed safe fallback past the PDF boundary.

The minimum safe free-first candidate still needs the production recovery rehearsal, explicit scope approval, tested adult registration, trainer verification, free-workout publication and playback, moderation, privacy and cross-role smoke tests. Test its protected delivery and obtain explicit permission for the public release of whichever scope is selected. Full-product readiness additionally requires the bounded provider windows and professional or commercial approvals below. The same application retains both sets of workflows.

### Consolidated founder actions when ready

1. Confirm whether the existing provider allowances still cover one limited LiveKit test window and the existing Bunny QA library. Supply balance and expiration only. Separately approve each exact QA test scope in the [provider packets](PROVIDER_ACCEPTANCE_APPROVALS.md) after it is pinned to a fixture and UTC deadline. Stripe stays in test mode with automatic transfers off. No test-window approval enables monetization in production.
2. Authorize a **production read-only recovery export** to an existing private local target, covering the logical database and all eight private objects. Approve secure handling and expiration for the copy. Keep provider keys, exports and object paths out of chat, GitHub and general logs. If the connected access cannot export, the production [Database Backups](https://supabase.com/dashboard/project/ptdoswinanmsldyefsjs/database/backups) and [Storage](https://supabase.com/dashboard/project/ptdoswinanmsldyefsjs/storage/buckets) screens are the access entry points. No restore targets production. This is a recovery rehearsal approval only.
3. Complete applicable qualified education, privacy/retention and trainer-insurance reviews, plus the sponsorship and paid Spotlight contract decisions. Keep these features restricted until their own acceptance evidence and operational approval exist. After recovery and hosted acceptance, present the single pinned production release request above.
