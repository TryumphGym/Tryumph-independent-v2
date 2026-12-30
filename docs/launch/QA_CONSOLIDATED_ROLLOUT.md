# Consolidated gate-off QA rollout

The isolated QA project is healthy. Read-only preflight confirmed the ledger and Worker identity. **Execution remains on hold until recoverability and the fallback rehearsal are verified.** Approval can be given conditionally. No deployment, migration, restore or fixture writes occurred during preflight.

| Pin | Exact value |
| --- | --- |
| Application | `297fac67e8054e6733a6f628a58237da9fe93e74` on `chatgpt/qa-feature-integration` |
| Branch base | `qa/launch-readiness` at `28734fefc77e8bc229a0e33df9ba98474119a0aa`, an ancestor, with zero QA-only and 87 candidate-only commits at inspection |
| Target | Existing Worker `tryumph-qa` and Supabase `nrnivekaxbmkkpvyuwyp` |
| Existing Worker and traffic | Deployment `1e6ab849-3e19-41ae-9eb9-d172d06d0f1d`, version `12f2d133-81d1-4e40-be47-556b2c8dc101`, tag `15367b898b63348c5c7a81c137420ccd1c9d2dda`, 100% traffic, unchanged `*/5 * * * *` schedule |
| Existing ledger | 57 Supabase ledger rows through source migration `0126_trainer_profile_visits`, with no candidate migration names applied |
| Pending source files | 109 added files and no modified historical migrations relative to deployed source. In exact order, the [pending manifest](QA_CONSOLIDATED_PENDING_MIGRATIONS.sha256) begins at `0128_creator_membership_metrics` and ends at `0238_qa_recording_harness`. SHA-256 `5e6bc0cc994487935fa7ef4b0bc03c433084e1d3c4908b429317dca3c01902be` |
| Worker entrypoint SHA-256 | `cb5586002a6b7895198742a721f92ec1e477cbea90b6b222e2062a1baa645d81` |
| Rendered QA Wrangler config SHA-256 | `760e26f5f8d29f644048fb30a2bb3d06d3ff3cbe189c55d23c7fa965650bc60c` |
| Sorted distribution manifest SHA-256 | `395d83ca1a1ca55a7cac79e0e82fa8c0eba6f3955834b5a3866d0609b0b1a8cf` |
| Retained QA archive SHA-256 | `54c0fc37e752f6e0888460b41f4527c48895ed92f52f746ac71903820174091e` for `tryumph-qa-297fac6-dist.tar.gz` |
| Retained fallback archive SHA-256 | `d69a861ee93848f7ffa1a35f54e894f3271f359585c20e4708b039ff82d1c38a` for `tryumph-qa-15367b8-dist.tar.gz`. Identity verified. Cross-version safety still needs the rehearsal below. |
| Automated validation | Targeted 38 regression tests passed, ordered isolated PostgreSQL replay passed, QA-bound build and Wrangler dry run passed. [Exact application CI](https://github.com/TryumphGym/Tryumph-independent-v2/actions/runs/52601281523) |

Hosted inspection found one private Storage object, membership commerce off, zero open or renewing membership orders, pending program orders, membership receipts, trainer earnings or recordings. The current private PDF review RPC is available to the service role and denied to browser users. The deletion case table has RLS enabled. The rendered configuration uses the same existing QA plain bindings and public test-mode identifiers. The sole proposed plain-binding change is `STRIPE_NEW_COLLECTION_PAUSED=true`. Existing secret bindings are retained. Both QA fixture gates, provider activation, recordings and fulfillment remain off. The candidate does not add a production queue or R2 binding.

## Exact approval request

> I approve only the gate-off QA rollout of application `297fac67e8054e6733a6f628a58237da9fe93e74` to existing Worker `tryumph-qa` and database `nrnivekaxbmkkpvyuwyp`, using the 109 files and exact artifact and configuration digests in this packet. I approve the new-collection hold and the named synthetic gate-off member, trainer and admin acceptance batch. Before any write, require a proven recoverable QA backup including the existing private object, a compatible isolated rehearsal on the post-migration schema, successful exact CI, and zero new cost. Stop on any identity, data, gate or migration drift. Keep all other restricted gates closed. This does not authorize production, external provider activation, real notifications, transactions or destructive account fulfillment.

## Execution stops and order

1. Verify a recoverable backup of the actual QA database plus its one private Storage object, using a distinct approved target and digest checks. No eligible restore target or backup evidence was confirmed. Confirm existing capacity at $0. Keep the migration and Worker on hold until the evidence is attached.
2. Rehearse the 109 pending files against an isolated copy of the current **hosted** schema and verify the archived Worker still protects independent PDF review, private media, accounts and provider boundaries against that upgraded copy. Clean replay is useful evidence and cannot substitute for this check. Migrations `0234` and `0236` revoke the old direct Spotlight administrative write paths. Allow a fallback only if its required gate-off workflows and private protections are proven; otherwise require a reviewed forward recovery before any writes.
3. After approval and the stops clear, verify source, artifact, prior IDs, current ledger and gate values again. Stage/apply only the listed migrations in order with ledger and role checks. Ensure nothing activates a provider or weakens restricted policies. Stop on any unexpected mismatch. From the retained artifact, the reviewed Worker command is:

   ```sh
   npx wrangler deploy --config dist/server/wrangler.qa-review.json --keep-vars --tag 297fac67e8054e6733a6f628a58237da9fe93e74
   ```

4. Verify the new version, tag, traffic, approved hold, preserved binding names and five-minute schedule. Run the approved batch below. Compare actual counts to the preflight baseline. Clean up only exactly registered synthetic test fixtures. Deletion testing is intake, hold and inventory only.

## Batched hosted acceptance

Use separately identified synthetic member A, member B, eligible trainer, pending or expired trainer, ordinary administrator, and founder roles. Reuse the 14 staged smoke tests and the already reviewed founder inventory and device checks. With exact QA targets and authorized fixture credentials loaded, run `npm run test:staging -- roles.staging.ts qa-fixtures.staging.ts social.staging.ts`. The social suite creates and removes its named synthetic posts and requests. The QA fixture suite uses the default closed mode. The workflow matrix below adds role actions beyond the automated smoke tests.

| Batch | End-to-end journey and required evidence |
| --- | --- |
| Member A, member B, guest | Adult synthetic sign-in, profile, free discovery, workout and calendar state, then Trybe admission, friend acceptance, messaging/privacy and notification preferences. Verify member B and guest cannot read the first member's data. Check expired or denied access and account switching on desktop and mobile. Open a synthetic deletion request and verify receipt across reloads, with no fulfillment. Verify closed payment and protected PDF paths do not issue checkout or signed URLs. |
| Eligible and ineligible trainers | Sign in and verify role/profile, Studio prerequisites and visibility of an owned synthetic draft. Exercise private education drafting, scope boundaries, credential/insurance failure and retry and valid form focus. Verify expired/unverified trainers cannot publish or host, opted-out trainers have no sponsor placement, and no test reaches recording, checkout or automatic delivery. |
| Ordinary admin and Founder HQ | Verify ordinary administrative queues and founder-only decisions remain distinct. Check approved synthetic credential and scoped independent content review. Exercise case revision mismatch, hold/resume, limited inventory and actor binding in the founder deletion queue. Test cross-role PDF review, empty and failed reads, Spotlight draft/scheduling ownership, and zero advertising proceeds from impressions or repeated reads. |
| Devices and gate-off exit | Keyboard and physical screen-reader pass across role sign-in, errors, disclosure, confirmation/cancel, focus restoration, private permission denial and account switching. Verify dormant QA membership and recording actions, unchanged private-object inventory and zero unintended finance, scan, recording, ad, notification or provider activity. Restore the agreed baseline. |

No paid or provider-active run is included. Scope and approval options are in the [consolidated founder decisions](CONSOLIDATED_FOUNDER_DECISIONS.md) and [fixture acceptance entry points](QA_FIXTURE_ACCEPTANCE.md). Earlier QA pins remain unchanged.

## Recovery evidence after conditional approval

The QA SQL endpoint reports PostgreSQL 17.12, 57 migration ledger rows and one Storage object. A socket-only PostgreSQL 17.12 instance in the existing workspace successfully restored and read a synthetic dump using a private Unix socket. A second isolated database on the same version replayed all 237 source migrations with synthetic Supabase schemas. Restoring that migrated database into a fresh database preserved the private PDF bucket and the service-only reviewer grant. This proves availability of local database tooling at zero additional cost. The environment still needs the actual QA application schema and data export, the existing private object bytes, and a compatible local Supabase Storage and Auth stack for the application and access probes. The plain PostgreSQL drill provides no evidence for those checks.

The isolated migration replay confirms that both direct browser updates in the archived `15367b8` Founder HQ Spotlight interface fail with `42501` on the candidate schema. PostgreSQL still restricts independent PDF review to the service role. Keep the Spotlight revocations and review boundary. An archived-Worker redeploy is insufficient as a recovery procedure. A compatible forward recovery must be pinned and rehearsed on the restored hosted copy before any approved QA write. The 109-file list, exact deploy pins and conditional approval are unchanged.

The input for that drill is a QA-only logical export covering application schema and data, the migration ledger, and the Auth and Storage records needed for the restore probes. Export the private object separately. Transfer both through a private channel and keep connection credentials out of the evidence and repository. Restore into an isolated instance with replacement local credentials and no outbound provider configuration. Record comparable database, object and permission results before and after the 109 migrations. A Free plan does not provide downloadable daily backups. [Supabase backup options](https://supabase.com/docs/guides/platform/backups)

### Founder export

The connected Supabase tools can verify the QA ledger and private object metadata. The logical export needs a PostgreSQL client and the existing QA database password, and the private file needs an authenticated Storage download. The export helper runs on the founder's device with Python 3.11+, PostgreSQL 17+ client tools (`psql` and `pg_dump`), and OpenSSL 3 available on PATH.

1. Open Tryumph-QA Storage, choose the private `program-downloads` bucket, open the folder containing its single file, and select **Download** from the file's menu. Save it locally as `qa-program-object.pdf`. Keep the bucket private. [QA Storage](https://supabase.com/dashboard/project/nrnivekaxbmkkpvyuwyp/storage/buckets)
2. Open the QA project and choose **Connect → Session pooler → View parameters**. Copy the **Host** only and confirm the port is **5432**. Keep the QA database password for the hidden prompt in the next step. [Tryumph-QA](https://supabase.com/dashboard/project/nrnivekaxbmkkpvyuwyp)
3. Download [the exporter](../../scripts/export-qa-recovery.py) with the repository's raw-file download button. Open a terminal on your device in the folder containing the exporter and downloaded file. Substitute only the Host and run the command below. On Windows use `py -3` in place of `python3`. The helper checks QA identity and inventory, exports over verified TLS and creates an encrypted file using the recipient's public certificate.

   ```sh
   python3 export-qa-recovery.py --host YOUR_SESSION_POOLER_HOST --object qa-program-object.pdf --output tryumph-qa-recovery.cms
   ```

4. Attach only `tryumph-qa-recovery.cms` to the recovery conversation. If the uploader requires a general file extension, rename it to `tryumph-qa-recovery.bin` first. The matching private key stays in the restricted workspace. Keep the password, raw database and original object out of the conversation and repository.

### Compiled Worker startup and separate forward recovery

The retained `297fac6` artifact failed a local Workerd startup probe with an undefined base class in a circular LiveKit SDK chunk. The source repair loads the webhook SDK after the request's existing configuration and signature-header checks. The fixed build started and served `/about` and `/admin` with outbound traffic blocked. The approved archive is unchanged and remains on hold. A rebuilt rollout artifact needs its own exact pin and approval.

The baseline 128 files and all 109 pinned pending files replayed on a local PostgreSQL 17.12 database with Supabase Auth and Storage services. PostgreSQL's post-migration PDF reviewer and Spotlight permissions passed. The migrated synthetic database and private file backend were restored separately. With a new local signing key, both identities signed in, the owner retrieved the exact bytes, and the unrelated and anonymous requests were denied. The recovery rehearsal still requires the authentic QA export.

`node scripts/build-qa-forward-recovery.mjs REVIEW_ARCHIVE NEW_LOCAL_DIRECTORY REVIEW_SHA256` creates a separate review-only artifact checked against the supplied SHA-256. The wrapper preserves application authorization and the newer Spotlight and PDF paths, filters runtime bindings to QA Supabase and gate-off settings, rejects drift, pauses scheduled work and returns retriable responses for provider ingress. It addresses regressions involving background work or provider ingress. It depends on the same application bundle for ordinary routes, so app regressions still require a targeted forward fix. The wrapper has no deployment approval.

#### Unapproved startup repair proposal

The two artifacts below used the original QA public build inputs and the same 109-file migration manifest. Both compiled Workers started in isolation with their routes checked and outbound network blocked. Both Wrangler dry runs exited without upload. This proposal does not alter or inherit approval from the pinned rollout.

| Artifact | Proposed identity |
| --- | --- |
| Source | `f3c7f1c970ff272d15237873af0218abe2e3c2e0` |
| QA application archive | `4a21f178679615e178f4b763214ab81ee05632fd7e9ade34716ea39111298d36` |
| QA application entrypoint | `0f89eb82dc39fcdbefa5f3edfeee13389516baf21ff01ec59d4dc751ec878fae` |
| QA application configuration | `760e26f5f8d29f644048fb30a2bb3d06d3ff3cbe189c55d23c7fa965650bc60c` |
| QA forward recovery archive | `3d537c795f7e1cb03a33935d2219d998082f4c14e10496eb652f0d46ac0cf186` |
| QA forward recovery configuration | `218890e51f2a0adc7da074c4d30d0478b405b7d1e36d17498e55b5b5ea407e99` |

Proceed to a new rollout review only after the actual QA export is restored, the private access and migration checks pass on that copy, and exact source CI completes.
