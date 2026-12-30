# Tryumph-QA prelaunch forward upgrade review

## What is worth keeping

Read-only inspection covered 168 application tables. The 11 Auth accounts comprise 10 reserved-domain accounts and the founder's QA email alias. All identities use email. Public application data includes test profiles and credentials, one linked fixture trainer, two QA attendance rows, activity and notification fixtures, and 124 completed Stripe event markers. There were no catalog content, purchase, payment, earning or recording rows and neither database commerce switch was enabled. The 24 tutorial rows contain the default blank, unpublished material.

The private `program-downloads` bucket has one object associated with a fixture account and no registered program asset. Earlier hosted evidence identifies a retained benign PDF. Current inspection covered metadata and did not verify the bytes. No customer account or irreplaceable product asset was identified. Keep the object and its private policy. [Prior fixture evidence](QA_INTEGRATED_CANDIDATE.md)

The project also holds the test inbox/Auth configuration, private Storage, founder and test account identities, and the provider links used for sandbox QA. These settings are reproducible, but a replacement project reference requires renewed access and configuration for the app, Auth, mail and providers. The connected Free organization already has two active projects, production and QA. Supabase permits two active Free projects. Pausing QA could free a slot for a replacement, but would create avoidable configuration and acceptance work. [Supabase Free project limits](https://supabase.com/docs/guides/platform/billing-on-supabase)

## Scope for the simpler QA approval

Use the existing QA project and Worker. Preserve the existing records and configuration, and accept QA-only forward recovery instead of requiring a complete export and restoration of the old test environment. No project, account, Storage object, table or migration history is scheduled for reset or deletion. The 109 SQL files may make their recorded schema and seed changes. The known analytics cleanup in `0208` currently has zero rows in its target table.

| Approval item | Exact scope |
| --- | --- |
| Supabase target | `nrnivekaxbmkkpvyuwyp`, current ledger 57 rows with `0126_trainer_profile_visits` baseline, fingerprint `6ddd52745e8d8fdcc7080e4bb8e9d29c4d1c7f493cb98a29f64dfb38e7f09ff9`, zero matches across all 109 pending names |
| Worker baseline | `tryumph-qa`, deployment `7055e61f-5940-4d1e-9f6e-2d6bc09da799`, version `5767d0e0-f6f3-45ec-98af-ee852846d2dc` tagged `30d59321a19b09dd1e4e33238df2cf6425b00250`, 100% traffic |
| Migration list | The existing 109 [ordered SQL files](QA_CONSOLIDATED_PENDING_MIGRATIONS.sha256), manifest SHA-256 `5e6bc0cc994487935fa7ef4b0bc03c433084e1d3c4908b429317dca3c01902be` |
| Application | Proposed `f3c7f1c970ff272d15237873af0218abe2e3c2e0`, archive SHA-256 `4a21f178679615e178f4b763214ab81ee05632fd7e9ade34716ea39111298d36` |
| Bindings and gates | Retain QA bindings. The proposed application configuration differs from the observed plain bindings only by adding `STRIPE_NEW_COLLECTION_PAUSED=true`. Leave Stripe in test mode with automatic transfers and scheduled recovery off. Preserve disabled commerce, provider and media gates and the verified `*/5 * * * *` schedule. No new queue or R2 binding. |
| Limited recovery artifact | Archive SHA-256 `3d537c795f7e1cb03a33935d2219d998082f4c14e10496eb652f0d46ac0cf186`. QA only, for provider-ingress or background-work incidents after the upgrade. Holds those operations and keeps the new PDF and Spotlight authorization paths. Other failures require a reviewed forward fix. |
| Acceptance | The existing synthetic [member, trainer, admin and device batch](QA_CONSOLIDATED_ROLLOUT.md#batched-hosted-acceptance). Keep provider activation, real notifications, actual account fulfillment and transactions outside the batch. |

Before any mutation, repeat the aggregate [SQL inventory](../../scripts/inspect-qa-forward.sql), compare all pending names and hashes, verify Worker identity, binding names and schedule, and confirm included capacity. Stop if QA has unexpected data, schema drift or an open gate. Pause fixture activity during the change. Apply the pinned files in order with ledger checkpoints, then deploy the exact repaired application and run the acceptance batch. Recheck inventory and confirm the private object, Auth accounts, PDF grants and disabled gates. Clean up only synthetic records created by the acceptance batch.

The old approval remains closed on its original conditions. The retained `297fac6` bundle failed startup, and the legacy Worker cannot perform the Spotlight writes revoked by the pending migrations. A project reset would not fix either defect. Exact CI for the repaired source passed, and the separate synthetic database and private object restore retained the authorization boundaries. This makes the forward path an option for disposable QA fixtures, subject to new approval. Production still needs its own backup, recovery and rollout review. [Exact repaired-source CI](https://github.com/TryumphGym/Tryumph-independent-v2/actions/runs/52764650178) · [Artifact hashes and recovery details](QA_CONSOLIDATED_ROLLOUT.md#unapproved-startup-repair-proposal)
