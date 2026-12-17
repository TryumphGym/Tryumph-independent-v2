# Gate-off policy foundations QA candidate

This is a separate proposed rollout. The [original QA pin](QA_ROLLOUT_CANDIDATE.md), [interface candidate](QA_NEXT_INTERFACE_ROLLOUT_APPROVAL.md) and its [98-file source manifest](QA_NEXT_INTERFACE_SOURCE_MIGRATIONS.sha256) remain frozen. The QA Supabase control plane reported `INACTIVE` on December 17. The hosted ledger, fallback compatibility, backup and artifact preflight are open.

| Item | Pin or evidence |
| --- | --- |
| Application | `ce44c9cec412e9d9d37d3a498cebcf989de2c3b6` on `chatgpt/qa-feature-integration` |
| QA branch | `28734fefc77e8bc229a0e33df9ba98474119a0aa` was an ancestor with zero QA-only and 79 candidate-only commits. Recheck both refs. |
| Target Worker | Existing `tryumph-qa`, last recorded version `12f2d133-81d1-4e40-be47-556b2c8dc101`, app `15367b898b63348c5c7a81c137420ccd1c9d2dda`. |
| Target database | Existing `nrnivekaxbmkkpvyuwyp`, last recorded migration `0126`. Confirm the current ledger, schema, privileges, RLS and private buckets by read-only inspection when available. |
| Ordered increment | `0228` qualified education authorship, `0229` retention preview, `0230` trainer insurance evidence, `0231` live sponsor receipts. [File hashes](QA_POLICY_FOUNDATIONS_MIGRATIONS.sha256) |
| Full source delta | 102 added migrations relative to the last recorded QA application. Sorted path-and-hash manifest digest `2d4ebca8e53749aeb3a136cf47dd99c4be6e92efba57aaac4cf52971e1b28ec2`. Hosted ledger reconciliation determines the actual apply list. |
| Local Worker entrypoint | SHA-256 `c16e8c837c36a1d80f8bc9555c436ec002fefbc6897f2449ec64d159c3c704dc` |
| Local loopback Wrangler configuration | SHA-256 `d98b815a355cc9ac2016d3169a5dded60075130d6f523450435c8302aee02b5e` |
| Local distribution manifest | SHA-256 `209649d88b943afe24a6ba034f0da4e4aec7cd3d990ddcabaddc2cd4ea101f67` |
| Policy foundation validation at `e567fce` | [GitHub Actions run 50159473027](https://github.com/TryumphGym/Tryumph-independent-v2/actions/runs/50159473027) |
| Exact revised candidate validation | [GitHub Actions run 50160296059](https://github.com/TryumphGym/Tryumph-independent-v2/actions/runs/50160296059). Require success before hosted approval. |

The first policy foundation application proof was pinned at `e567fce`. This revised proposal incorporates a browser-proven fix for duplicate component keys in the two Founder HQ sponsorship desks. Migration hashes are unchanged. The local loopback bundle and Wrangler dry run are verified for the revised pin. The local hashes identify isolated test artifacts. Hosted QA artifact and configuration hashes still require the preflight below.

## Hosted preflight and sequence

1. Reconfirm application, branch ancestry and QA target identities, deployed version, route and traffic, schedule, QA credential scope, recoverable backup and private objects. Pin the actual ordered migrations and the rendered QA artifact and configuration digests. Confirm existing capacity at $0 incremental cost.
2. Test the exact fallback Worker against the reconciled post-migration schema in isolation. In particular, check private PDF reviewer authorization and protected media, read existing education and credential reviews, and confirm legacy sponsorship draft functions are harmless with every delivery gate closed. Stop for incompatible fallback or drift before applying. A forward recovery needs its own review.
3. Apply only the approved ordered migrations to QA. Verify each ledger entry and affected private policy before deploying the exact approved existing QA Worker artifact. Confirm version, source, traffic, routes and schedules.
4. Run the synthetic cases below plus the [existing gate-off regression batch](QA_NEXT_INTERFACE_ROLLOUT_APPROVAL.md#authorized-sequence-if-the-exact-request-is-approved). Keep Stripe checkout, memberships, automated transfers, scheduled recovery, LiveKit billing, recording, ad delivery, Spotlight paid fulfillment, media, PDF scanning and delivery, progress photos, real notifications, youth, nutrition and destructive account workflows gated as documented in preflight. Keep LiveKit attendance-only isolation.
5. Compare payment, earnings, transfer, notification, recording, PDF scan and ad/provider effects against the preflight baseline. Clean up only registered synthetic fixtures under the exact approved cleanup, with no actual account deletion, session changes or retention enforcement.

## Synthetic acceptance

| Journey and roles | Evidence |
| --- | --- |
| Education author, independent reviewer, publication editor, unrelated trainer, member and visitor | Use separate synthetic scoped author and reviewer attestations. Check that the trainer can draft and submit only for the authorized scope. Deny self-review, stale revision and self-publication. A separate editor can publish only the synthetic fixture with scoped authorization. Verify member goal context, draft privacy and removal from member view on qualification revocation. No real contribution or qualification claim. |
| Insurance trainer, unrelated trainer, ordinary member and admin | Start with pending state and no exposure before authorization. Submit a benign synthetic document through the existing private bucket; retry the same attachment after an interrupted registration. Verify unrelated and anonymous object access denial, independent review, renewal state and unchanged eligibility. Verify attached evidence cannot be overwritten or deleted through the trainer UI. |
| Founder retention preview and ordinary admin denial | Compare counts for aged recording metadata, privacy observations, verified deletion intake and hold fixtures. An ordinary admin cannot obtain the founder aggregate. Observe stable source counts and no purge, deletion worker or provider call. |
| Live sponsorship and Spotlight | Confirm trainer and Founder reporting scopes and the 50/50 net rule. Check that mere impressions and reloads create zero receipts, admission or earning entries. Real delivery, receipt ingestion and settlement remain gated. Verify complimentary draft scheduling remains separate from paid packages and creates no charge. |
| Disaster recovery | Keep the hosted restore outside this approval. Local manifest checking requires distinct QA and disposable targets, SQL and private-object checksums, owner/outsider/anonymous probes and a financial record digest. Obtain a separate synthetic restore authorization after capacity and target validation. |

## Physical-device screen-reader and hosted checks

Use a desktop keyboard with NVDA on Windows or VoiceOver on macOS, and a physical phone with VoiceOver on iOS or TalkBack on Android. Record hardware, OS, browser and screen-reader versions, route, role, expected and observed spoken output, focus order, consent/access result and retry behavior. A browser accessibility tree cannot establish spoken output.

- As a visitor, navigate by headings and landmarks to sign-in, registration and recovery. Verify selection, errors and the missing-route return are announced and keyboard accessible. Avoid real email.
- As a synthetic member, check a public discovery result, failed read and retry, private permission denial, a gated download and account switching. Verify loading, empty and restricted states are distinct and prior private data disappears on switch.
- As a trainer, open Studio credentials and Tryumph School. Verify disclosure state, form field names, status and error announcements, and focus after a pending submission. Verify protected or unavailable actions are absent from the tab and swipe order.
- As an ordinary administrator and as Founder HQ, verify private review boundaries, authorization denial, retry and empty queue announcements. Verify the retention report appears only for the designated founder and conveys its read-only scope.
- For gated media, paid, recording and provider-backed actions, repeat applicable cross-role and assistive-technology journeys only in the corresponding separately authorized QA window.

## Approval wording after hosted preflight

> I approve the gate-off QA-only rollout of application commit `ce44c9cec412e9d9d37d3a498cebcf989de2c3b6` to existing Worker `tryumph-qa` and database `nrnivekaxbmkkpvyuwyp`, using the exact hosted artifact, configuration and ordered pending migration hashes and safe fallback identities in the completed preflight. I approve only the synthetic cross-role and device acceptance and registered fixture cleanup in this packet. Stop on drift, unsafe fallback, unavailable verified backup or capacity, unexpected data or target, approval-bound gate changes, spending or any provider or financial effect.

The [founder decision record](FOUNDER_DECISIONS.md#option-a-decisions-recorded-december-17-2026), [requirement-level residuals](FOUNDER_EXTERNAL_ACCEPTANCE.md) and [bounded provider packets](PROVIDER_ACCEPTANCE_APPROVALS.md) govern later authorizations. No release or scope change is proposed here.
