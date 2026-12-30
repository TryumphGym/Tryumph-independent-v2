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
