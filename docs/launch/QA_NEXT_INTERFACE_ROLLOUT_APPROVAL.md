# Next gate-off QA rollout approval request

Status is **prepared for review, blocked on hosted preflight**. QA Supabase `nrnivekaxbmkkpvyuwyp` reports `INACTIVE`. The original [pinned QA candidate](QA_ROLLOUT_CANDIDATE.md) remains frozen. This request describes a separate candidate and grants no authority to roll out until the founder explicitly approves the completed hosted preflight. The [founder decision packet](FOUNDER_EXTERNAL_ACCEPTANCE.md) covers the other acceptance decisions.

## Source and artifacts

| Item | Pin |
| --- | --- |
| Application SHA | `5143e33bd58f7b1b2de93d91cd30b071375f483c` on `chatgpt/qa-feature-integration` |
| Existing QA branch | `28734fefc77e8bc229a0e33df9ba98474119a0aa` is an ancestor. Local comparison yielded 0 QA-only and 74 candidate-only commits. Recheck both refs before any merge. |
| Existing QA Worker | `tryumph-qa`, `https://tryumph-qa.mackenzie-anne-ryan.workers.dev`. Last recorded version `12f2d133-81d1-4e40-be47-556b2c8dc101`, source `15367b898b63348c5c7a81c137420ccd1c9d2dda`. Verify current version, source, traffic and schedule when preflighting. |
| QA Supabase | `nrnivekaxbmkkpvyuwyp`. Last recorded hosted ledger through `0126`. Read and reconcile the current ledger, schema, RLS and private buckets before approval. |
| Migration scope | 98 migrations added after the last recorded QA source, ending at `0227`, with zero changes to older migrations and no new migrations relative to the previous pinned candidate. The ordered per-file SHA-256 manifest digest is `ab6e8e87b94b126fe66bddb193bb4df570a6a61bc05e420099a63e8ebdebc45a`. The [98-file source manifest](QA_NEXT_INTERFACE_SOURCE_MIGRATIONS.sha256) is verified against the pinned commit. The hosted apply list still requires ledger reconciliation. |
| Local Worker entrypoint | SHA-256 `e824d14e159877d1cb6c4ccf25b2ab3aaaf47ed295ad70db2d03d900d1b81f04` |
| Local loopback Wrangler configuration | SHA-256 `d98b815a355cc9ac2016d3169a5dded60075130d6f523450435c8302aee02b5e` |
| Local distribution manifest | SHA-256 `96c4ea6d2d55010bcc9588a538d1e42837502b94a335175d3a7a2edc52ef8f11` |
| Validation | Local loopback build and Wrangler dry run passed. Consolidated [CI run 50076862437](https://github.com/TryumphGym/Tryumph-independent-v2/actions/runs/50076862437) passed 1,117 regression tests in 299 files, 172 browser cases, TypeScript, lint, build and ordered migration replay through 0227 on the exact app SHA. |

Reproduce the source inventory from the pinned commit.

```sh
git diff --name-only 15367b898b63348c5c7a81c137420ccd1c9d2dda..HEAD -- migrations |
  LC_ALL=C sort | xargs sha256sum | sha256sum
```

The local artifacts use an isolated loopback Supabase fixture. Before asking for authorization, render the QA-only Wrangler config for the existing Worker and exact QA Supabase project. The repository config can contain production resource identifiers. Publish only the hosted artifact and configuration digests, the ordered pending migration file hashes, gate values, verified secure fallback and possible recovery blockers. The founder should review a single updated request with those fields populated.

## Approval wording to use after preflight

> I approve the gate-off QA-only rollout of application commit `5143e33bd58f7b1b2de93d91cd30b071375f483c` to the existing `tryumph-qa` Worker and `nrnivekaxbmkkpvyuwyp` QA Supabase project, using the exact hosted artifact, configuration, ordered pending migrations and fallback identities recorded in the completed preflight. I approve only the synthetic gate-off acceptance and cleanup listed below. Stop on drift, incompatible fallback, missing recoverable backup, unavailable free capacity, any production target, or any gate, provider, spend or data surprise.

## Authorized sequence if the exact request is approved

1. Recheck branch ancestry, migration and artifact hashes, QA-only resource and credential identities, current traffic, exact gate values, database and private-object recoverability, prior Worker and five-minute schedule. Leave a previously disabled QA project on its existing plan. Any reactivation or capacity change is separate.
2. Verify prior Worker compatibility in isolation before changing either service. Review migrations `0224`–`0227` and earlier private-storage or reviewer policy boundaries. Stop before applying if the existing Worker would lose required safety or functionality before the candidate is available. An incompatible fallback requires a reviewed forward recovery.
3. Apply only the reconciled QA migrations in reviewed order. Verify each ledger entry and affected private policy. Deploy only the named existing QA Worker with reviewed hashes and verified gate-off bindings. Verify tag, version, traffic and schedule.
4. Use synthetic visitors, members, trainers, ordinary administrators and Founder HQ. Verify mobile/desktop layout, missing-route focus and keyboard recovery, trainer and program unavailable and retry states, wallet retry with checkout unused, credential and sponsor inventory read failure blocking writes, and approved synthetic inactive draft handling. Exercise private-workout/export, Trybe admissions, trainer moderation, coaching revoke, cross-account switch and unauthorized routes. Keep receipt-only deletion testing. Verify dormant or denied Stripe webhook routes and protected media as specified in the [original packet](QA_ROLLOUT_CANDIDATE.md#qa-sequence).
5. Compare financial, notification, recording and private fixture counts against the exact baseline. Clean up only registered synthetic fixtures. Preserve all restricted gate values, including payment and membership, transfers, scheduled Stripe recovery, recording, media, scanning, photo, ad and messaging-delivery gates. Keep LiveKit attendance-only isolation. Report the deployed Worker version, actual migration ledger, evidence and failures.

## Remaining screen-reader and screen-completion checks

The local Chromium accessibility-tree scan found names for the interactive roles checked across 63 route and role combinations. Browser evidence includes keyboard recovery, focus on the missing-route heading, named form controls and contrast. These checks do not establish spoken behavior on a physical device. Keep implementation credit for the open accessibility and screen-completion requirements pending their remaining checks.

| Journey | Pass condition |
| --- | --- |
| Visitor and sign-in | With a desktop screen reader and keyboard, and a mobile screen reader using its navigation gestures, reach the skip link and primary heading. Check the sign-in and recovery field names, role selection announcement, error announcement and route recovery. Use a synthetic account and no real email delivery. |
| Member and protected access | Follow a program, trainer or workout route, exercise a failed read and retry, and verify the status is announced and the next action is reachable. Wallet failure must announce the error and offer retry while leaving checkout disabled. An unavailable, signed-out or unrelated account must not see a purchase, download or access status it cannot use. |
| Trainer and Founder HQ | Navigate into credentials, sponsorship review and private review queues. Check that headings and scope are announced, loading and denied data cannot expose stale actions, retry or renewal moves focus to a useful location, and closed controls leave the tab and swipe order. Use synthetic fixtures and no provider activation. |
| External or provider-backed controls | Record the separate approval, device, assistive technology, gate and expected outcome before any provider-active case. Paid Spotlight, recording, protected media, educational publication and deletion fulfillment follow the decisions and acceptance in the [founder packet](FOUNDER_EXTERNAL_ACCEPTANCE.md). |

Record device, OS, browser and screen-reader versions, expected and observed announcements, focus and retry outcome, and any defects. Use actual device screen readers for the remaining manual checks. Record payment, storage and provider effects against the approved gate-off baseline.

The request excludes production, provider activation, real notification delivery, external communication, costs and transactions. Hosted order, hashes and gate values must be rechecked once the existing QA project is available.
