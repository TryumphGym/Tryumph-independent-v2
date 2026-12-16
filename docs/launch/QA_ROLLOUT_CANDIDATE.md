# Consolidated QA rollout candidate

**Application source** `f561b18c56f9c46b54b69253823dd98e38d456c1` on `chatgpt/qa-feature-integration`. The tracker records 782 implemented of 815, 32 partial, one deferred, 61 hosted-verified and zero release-ready. This packet pins a source candidate for QA review.

| Item | Verified evidence |
| --- | --- |
| Source reconciliation | `qa/launch-readiness` at `28734fefc77e8bc229a0e33df9ba98474119a0aa` is an ancestor. The comparison was 0 QA-only commits and 61 candidate-only commits. Re-fetch both refs before updating the QA branch. |
| Isolated QA database | Supabase project `nrnivekaxbmkkpvyuwyp` reports `INACTIVE`. The latest recorded hosted acceptance is through migration `0126`. The hosted ledger and current catalog must be read after the project is available. |
| Isolated QA Worker | `tryumph-qa`. The last recorded hosted acceptance served `15367b898b63348c5c7a81c137420ccd1c9d2dda` on version `12f2d133-81d1-4e40-be47-556b2c8dc101`. Verify the live version, traffic allocation, current bindings and five-minute schedule during preflight. |
| Ordered SQL | The source comparison from the last recorded hosted SHA contains 97 added migrations, ending at `0226`, with zero changed or deleted older migration files. The SHA-256 digest of their ordered per-file checksum manifest is `cd5d4a85c8c532286e6e4ff1923fec8acf894a3cc7f9223322afab6611efee50`. This is a source inventory. The hosted ledger determines which transactions remain to be applied. |
| Local build and dry run | Worker entrypoint SHA-256 `9f028c61570b10228ce9c65335d0fe71886c9db83577289a9ae102ba6adbd003`. Local Worker configuration SHA-256 `d98b815a355cc9ac2016d3169a5dded60075130d6f523450435c8302aee02b5e`. Local distribution manifest SHA-256 `943e2ed38876ec68511e7e2231d3102977f750b0c79d12c3bfbbc7e806b73481`. These outputs target the isolated loopback fixture. Render and pin the hosted QA artifact after identity and ledger preflight. |
| Full validation | [GitHub Actions run 49799205907](https://github.com/TryumphGym/Tryumph-independent-v2/actions/runs/49799205907) covers the pinned application SHA. |

Reproduce the migration inventory from a checkout of the pinned application SHA.

```sh
git diff --name-only 15367b898b63348c5c7a81c137420ccd1c9d2dda..HEAD -- migrations |
  LC_ALL=C sort | xargs sha256sum | sha256sum
```

## QA sequence

1. Confirm the QA project is active with the existing allowance and billing settings. Read the hosted migration ledger, schema, RLS, private bucket settings and Worker bindings. Compare migration bodies and existing objects with the pinned source. Check the provider identities against the isolated QA resources and verify the current intentional gates.
2. Review the exact target-specific artifact and migration order for compatibility with the prior Worker and existing QA data. The project Wrangler configuration has production resource identifiers. Render a separate QA-only configuration with the QA project, Worker and approved isolated bindings, and digest that artifact before requesting rollout approval. Confirm a recoverable database and private-object snapshot and a compatible fallback Worker. Rehearse the verified migration sequence in isolation before applying it to hosted QA.
   In the final trio, `0224` requires an expected campaign revision for existing Spotlight drafts, `0225` adds the bound playback admission RPC, and `0226` adds the account-bound manual totals RPC. The new application calls all three. Confirm this schema before routing traffic to the new Worker. A previous Studio can read campaigns after `0224`, while writes missing the expected revision will be rejected.
3. With approval for the reviewed rollout, fast-forward `qa/launch-readiness` to the candidate if ancestry still matches. Apply only the reconciled QA transactions in the reviewed order, validate after each transaction, and serve the approved Worker version. Verify the schema ledger, private access policies, Worker source tag, traffic allocation and prior schedule.
4. Keep memberships, native program checkout, automatic transfers, scheduled Stripe recovery, manual QA transfers and refunds, paid LiveKit, downloads, PDF scanning, photo hosting, Bunny protected playback, real advertising and recording disabled. Verify the existing attendance-only LiveKit isolation and Stripe test mode. Any separately approved provider rehearsal uses its own scoped packet.
5. Run desktop and mobile synthetic member, trainer and admin journeys. Cover private workouts and export, direct privileged-route denial, Studio playlists and release scheduling, credential failures and recovery, moderation history retry, private Trybe admissions, coaching revocation, and unauthenticated media denial. Compare financial, notification and recording counters to the baseline and remove only the exact authorized synthetic fixtures.

Hosted migration or Worker approval applies to a separate reviewed change once the hosted baseline is available. Provider windows and founder policy decisions are tracked in the existing acceptance packet. [Provider acceptance and approvals](PROVIDER_ACCEPTANCE_APPROVALS.md) · [Last integrated QA evidence](QA_INTEGRATED_CANDIDATE.md)
