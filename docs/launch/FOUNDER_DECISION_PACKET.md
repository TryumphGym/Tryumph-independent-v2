# Founder decision packet

Reply with numbered choices and the requested details, for example **1A, 2A, 3A**. Each choice applies only to its stated scope. The comprehensive 815-requirement product remains the target. The gate-off QA deployment of `8761153` has separate approval. Provider windows, production release and destructive fulfillment each need their own approval.

## 1. Give the recovery operator access to a production copy

- **Decision:** Choose how to hand off the database and all eight currently inventoried private objects. Read-only export and isolated rehearsal are already authorized.
- **A (recommended):** Use the existing Supabase **Connect** panel and the [encrypted exporter](../../scripts/export-production-recovery.py) on a trusted computer. Enter current credentials at hidden local prompts. Transfer only the encrypted archive to the isolated recovery workspace.
- **B:** Download an existing Supabase backup if available under the current plan and provide an encrypted bundle containing the matching eight private object versions and manifest. Ask the operator to verify restore compatibility before transfer.
- **Implications:** $0 additional only within existing capacity. Production personal data requires restricted storage, short retention and authenticated transfer. Neither path changes production. A database dump alone leaves Storage unrecoverable.
- **Unlocks:** `F29-610f777e23` recovery, `F29-e9c8d40d84` rollback; prerequisites for the final release approval.

## 2. Approve the Bunny and private PDF QA windows

- **Decision:** Confirm the existing QA allowance, authorize one approved synthetic workout clip and one benign synthetic PDF, and give a UTC deadline.
- **A (recommended):** Reuse the existing private Bunny QA library `831745` and one short synthetic fixture. Allow bounded signed playback/expiry and raw denial probes. Approve an independent benign PDF scan, review and entitled access as a distinct sub-window. Use at most one replacement clip upload if the existing fixture cannot serve the approved public playback case, and only within the confirmed allowance.
- **B:** Wait for confirmed credits or an existing included private library and continue local fixture tests and hosted gate-off checks.
- **Implications:** $0 new spending. Storage, encoding, requests and egress consume included capacity. Private assets must stay private. Use no production or client media and return the applicable gates to closed at the deadline.
- **Unlocks:** `F14-f4c595e0b9`, `F19-2ff973ccf2`, `F29-0478efc443`, `F29-48eb06939e`, `F29-5aecbd0ff5`, `F29-1997f09f85`.

## 3. Approve LiveKit attendance and recording windows

- **Decision:** Confirm available QA participant and egress capacity. Authorize a two-person attendance-only room with one reconnect, and separately choose whether to authorize a short private trainer-only capture and import.
- **A (recommended):** Start with one QA room, two reserved participants, at most 15 minutes and one reconnect with the payment hold intact. Approve a distinct recording step only after verifying one private capture destination, sufficient LiveKit/storage/Bunny capacity and trainer-track isolation. Cap the capture at one minute and authorize one import with retry of the same fixture only.
- **B:** Approve attendance only and wait for verified recording destination and egress capacity. Keep private/paid rooms in their separate sandbox matrix.
- **Implications:** $0 new spending. Participant minutes and capture/import use distinct allowances. Synthetic accounts and tracks only. Independent review, membership isolation and exact cleanup remain mandatory before marking the paths accepted.
- **Unlocks:** `F29-25bf6a1d98`, `F29-ba3fb62b3b`, `F29-76d753cb7c`, `F29-302acc0510`.

## 4. Approve Stripe sandbox parity and payment cases

- **Decision:** Confirm test-mode access and authorize the same linked synthetic v1 account comparison, one new synthetic v2 recipient, and the named checkout/attendance and reconciliation cases you want run.
- **A (recommended):** Authorize read-only parity first, then a separate test-mode matrix with exact synthetic actors and an expiry. Scope checkout, attendance, cancellation, refund, dispute and replay to the [listed provider cases](PROVIDER_ACCEPTANCE_APPROVALS.md#stripe-payment-and-attendance-sandbox). Keep automatic transfers off. Treat reversal and payout verification as sandbox observations or explicit synthetic cases.
- **B:** Approve v1/v2 read-only comparison now and hold new accounts and all checkout scenarios until a later signed packet.
- **Implications:** $0 new spending and no live payments. Sandbox amounts are nominal. Verify no live credentials, settlements or payouts. Keep existing Connect webhook subscriptions and live eligibility untouched.
- **Unlocks:** `F28-2cfad89096`, `F29-7d9ea45b64`, `F29-8157bcbad6`; provider-dependent membership, admission, coaching and payout end-to-end checks.

## 5. Approve the live sponsorship contract and signed receipt source

- **Decision:** Name the direct sponsor or provider/gateway, approved event and evidence, allowable fee deductions, recognition timing, correction/reversal handling and settlement responsibility.
- **A (recommended):** Start with a reviewed direct-sponsor pilot contract and one signed QA receipt plus replay and correction. Keep gross receipts, actual fees, live admission and downstream payouts separate. Apply the approved live 50/50 net split.
- **B:** Select a provider-backed contract after reviewing its signed receipt and attributable fee support, leaving activation on hold until approved.
- **Implications:** QA cap $0. Any real creative delivery, fees or contract spend needs a separate quote and approval. Evidence and privacy terms determine whether delivery can be recognized as revenue. Signed ingestion is locally implemented behind its own closed gate.
- **Unlocks:** `F15-bc0c63d012`, `F29-c87fb2122e`.

## 6. Approve paid Spotlight terms

- **Decision:** Select actual package prices and duration, inventory, eligibility, disclosure, refunds, cancellation, fulfillment, reconciliation and dispute ownership. The prior illustrative values remain illustrative.
- **A (recommended):** Approve a small fixed-price package catalog with founder-controlled inventory and reviewed refund terms. Retain 100% of verified net proceeds for Tryumph and use a separate synthetic Stripe window for fulfillment and reversals.
- **B:** Approve one fixed-price package first, keeping other packages closed until the pilot validates fulfillment and refunds. Keep complimentary placements separate in both cases.
- **Implications:** QA cap $0. Payment fees, refund obligations and sponsored-placement disclosures require commercial and legal review before real collection. Incorrect fulfillment could oversell inventory or credit the wrong party.
- **Unlocks:** `F24-66bda4142a`, `F24-88588ca33c`, `F27-ee6a0a64a4`, the paid Spotlight portion of `F31-fe1f9ad1cd`.

## 7. Assign qualified education authors and independent reviewers

- **Decision:** Name authors and reviewers and approve the topics, qualifications and separate publication authority.
- **A (recommended):** Use qualified existing capacity to review one sourced sample per agreed topic, with qualifications matched to the topic and independent editorial approval.
- **B:** Request a qualified external reviewer’s quote and keep the educational material unpublished until reviewed.
- **Implications:** $0 if covered internally. External review requires a quote. Review protects users from unsupported clinical or exercise claims. Goal tracking and educational release remain distinct.
- **Unlocks:** `F06-7052ae1771`, `F06-bc8193069a`, education portions of `F31-fe1f9ad1cd`.

## 8. Approve trainer insurance policy

- **Decision:** Have an insurance adviser and counsel confirm what coverage qualifies, applicable jurisdictions, proof, expiration, renewal, exceptions and an effective date.
- **A (recommended):** Verify independently reviewed individual coverage in the existing trainer evidence workflow before an approved enforcement date.
- **B:** Approve a reviewed limited activity or jurisdiction policy pending verification of broader coverage, then phase in enforcement under signed terms.
- **Implications:** Insurance premiums and review fees are unquoted. Coverage language and dates affect trainer eligibility and liability. Existing trainer eligibility stays under the established rules until enforcement approval.
- **Unlocks:** `F21-e0edfd8bea` and production trainer eligibility acceptance.

## 9. Approve retention, deletion fulfillment and incident ownership

- **Decision:** Approve the record-class disposition, lawful holds, backup expiry, access/session revocation, shared-content treatment, provider-copy disposition, audit evidence and an accountable operator. Also name the support/privacy escalation and incident owner who can pause collection and approve recovery.
- **A (recommended):** Have privacy counsel review the existing privacy-first retention matrix. Accept the reviewed policy, name an owner and backup operator, and approve one synthetic gated fulfillment rehearsal before permitting any real destructive action.
- **B:** Approve a qualified, auditable manual fulfillment workflow under the same privacy duties until automation and independent recovery are proven.
- **Implications:** No live deletion or session changes under this approval. External legal review and storage changes require quotes. Retain lawful financial and safety records, verify serialized evidence and recovery, and keep personal information out of general logs.
- **Unlocks:** `F17-22b9d8936c`, `F30-74fd8cccf3`, `F30-dbc29f9280`, the fulfillment portion of `F31-fe1f9ad1cd`.

## 10. Approve centralized merchandise direction

- **Decision:** Reopen `F23-625672b287` for full-product delivery and approve the merchant model, catalog ownership, geography, stock/inventory source, shipping, returns, taxes, disputes and support ownership.
- **A (recommended):** Validate a hosted merchant-of-record option with an approved small catalog, clearly allocated tax/return obligations, authorized cost cap and isolated synthetic checkout evidence.
- **B:** Have Tryumph act as merchant, using a reviewed fulfillment partner after establishing tax, payment dispute, inventory and consumer-support responsibilities.
- **Implications:** Decision and vendor evaluation $0. Any agreement, purchase or live charge requires a quote and separate approval. The centralized store and existing trainer storefront links have different operational responsibilities. Scope changes must be explicit in the tracker.
- **Unlocks:** `F23-625672b287`.

## 11. Approve final release and physical accessibility acceptance

- **Decision:** Name the reviewer for physical mobile screen-reader checks, approve a least-privilege synthetic ordinary-admin fixture for the role matrix, and later approve the exact comprehensive production release after all scoped evidence and the real restore are ready.
- **A (recommended):** Use existing devices, the ordinary-admin fixture with time-limited access and a qualified internal reviewer, then approve one exact production artifact, migration set, recovery target and gate matrix after the go/no-go review.
- **B:** Have an independent accessibility reviewer run the same role matrix and delay production approval until the acceptance evidence and recovery are complete.
- **Implications:** $0 using existing capacity. External verification needs a quote. The production gate matrix and exact source, artifact, configuration and rollback digests must agree. This decision packet does not authorize production deployment.
- **Unlocks:** `F31-120ff598d2`, `F31-fe1f9ad1cd`, `F30-f9e0eb8d12`, `F26-36cc9aadac` and comprehensive release-readiness sign-off.

## 12. Approve the remaining synthetic communication and private-media windows

- **Decision:** Separately authorize the support email route, private progress photos and classroom text-chat boundary checks. Name the existing controlled inbox, synthetic actors, permitted actions and a UTC deadline for each window.
- **A (recommended):** Approve one controlled support message to the existing QA inbox, one private photo with one authorized and one unrelated synthetic account, and one isolated class chat with two reserved participants. Verify permission withdrawal, moderation and fixture-scoped cleanup. Apply each gate only for its approved test.
- **B:** Approve only database and browser denial checks until the controlled inbox, private bucket and synthetic room are available. Keep real notification delivery closed.
- **Implications:** $0 new spending, within verified existing email, Storage and LiveKit allowances. No live member notices or real images. Treat chat and private images as sensitive and verify admin and outsider boundaries.
- **Unlocks:** `F12-b516373430`, `F29-0f796a35c2`, `F06-66d04d5716`, `F07-d80bfaf25c`, `F30-a79bab4d33` and the classroom chat checks in the [provider scopes](PROVIDER_ACCEPTANCE_APPROVALS.md#live-classroom-text-chat).

## Dashboard and secure handoff instructions

### Production export from Supabase

For the current no-local-install workflow, follow the [online production backup handoff](ONLINE_PRODUCTION_BACKUP.md). The earlier local exporter instructions below also describe the underlying certificate and inventory safeguards.

1. Sign into the [Supabase production project](https://supabase.com/dashboard/project/ptdoswinanmsldyefsjs). Verify the reference is `ptdoswinanmsldyefsjs`, not Tryumph-QA. Open **Database → Backups → Scheduled**. If a backup already has a **Download** action on the current plan, note its timestamp and ask the recovery operator to confirm compatibility before choosing it. Do not select Restore, PITR, Upgrade or Reset database password. [Production backups](https://supabase.com/dashboard/project/ptdoswinanmsldyefsjs/database/backups/scheduled)
2. For the recommended logical export, open **Connect** at the top of the production project. Choose **Session pooler** if your trusted computer uses IPv4, or **Direct connection** if it can reach the IPv6 endpoint. In the parameters view, use the displayed **Host** and port **5432**. Do not use Transaction pooler. Retrieve the existing database password from its secure saved location. If no existing authorized credential is available, report **database access unavailable** and keep the approved operation read-only.
3. Open **Project Settings → API Keys**. Use an existing authorized production server credential for private Storage. Do not create, rotate or paste credentials into chat, email, screenshots, Git or a shared terminal. If production uses an existing legacy service-role credential, its authorized custodian enters it only at the exporter's private hidden prompt.
4. Under **Storage → Buckets**, confirm access to the existing private buckets and use the inventory reported by the exporter. The reviewed baseline has eight private objects. Check **Usage** for included egress before exporting. Never make a bucket public. If doing the backup alternative, download each matching private object from its existing bucket, record its bucket, object path and version where exposed, then put its bytes and manifest in the same approved encrypted handoff. Keep names and file paths out of chat.
5. Download the [production recovery public certificate](production-recovery-recipient-public.pem). Verify the SHA-256 fingerprint `309a6829026f1e778da9f50fb784a25b5ce294575a9ebf1845e2d7fee0185b52`. It expires January 14, 2027 at 01:04:52 UTC. Use a trusted local computer and the command in the [recovery handoff](COMPREHENSIVE_RELEASE_NEXT_DECISIONS.md#production-recovery-handoff). Credentials are entered at hidden prompts. Use the exact included-byte cap verified from existing allowance. Stop if the ledger, objects, access, certificate or capacity differ.
6. Transfer only the encrypted `.cms` handoff through the approved private channel. The recovery operator decrypts it in the isolated target and compares archive, object and database digests, schema/RLS, roles, financial state and forward recovery. A production restore is outside this scope.

### Provider capacity and authorization

- **Bunny.** Open **Billing** in your Bunny dashboard. Check credit balance, expiry and automatic recharge. Confirm recharge remains disabled. Open **Stream → Video Libraries → Tryumph QA**, verify ID `831745`, private playback configuration, and the one usable synthetic clip. Check **Usage** for storage, encoding and bandwidth already consumed and whether the approved window fits the remaining credit. Reply with library ID, balance, expiry, recharge state and a UTC window, plus **2A** or **2B**. Do not send the API key, token key or playback URL. [Bunny dashboard](https://dash.bunny.net/)
- **LiveKit.** Open **Tryumph Gym** in LiveKit Cloud project selector and verify `p_trudr7mfbzi`. Open project **Usage** for participant minutes and recording/egress, then the account **Billing** view for plan, credit balance, expiry and any overage terms. Confirm the allowance covers the two reserved identities and requested window, and that the private recording destination and Bunny import allowance are verified if recording is included. Reply with project ID, remaining included capacity, expiry, recording yes/no and UTC window, plus **3A** or **3B**. Do not send keys or tokens. [LiveKit Cloud](https://cloud.livekit.io/)
- **Stripe.** Use the dashboard account selector to enter the existing **Tryumph Gym sandbox**. Confirm the sandbox indicator, test publishable key starts with `pk_test_`, existing synthetic Connect trainer is present, and **Developers → Webhooks** or **Workbench → Webhooks** shows the QA destinations. Confirm the permitted test clock and sandbox Connect access for the selected scenarios. Reply **sandbox confirmed**, list authorized numbered cases from the existing packet, name the synthetic actors or use the existing reserved fixtures, and give a UTC deadline plus **4A** or **4B**. Do not send keys, webhook secrets or card details. [Stripe Dashboard](https://dashboard.stripe.com/) · [Named Stripe cases](PROVIDER_ACCEPTANCE_APPROVALS.md#stripe-payment-and-attendance-sandbox)

For each provider window, reply with **maximum $0 new spending**, the named fixture, exact permitted action(s), and expiration in UTC. If the dashboard omits the relevant limit or expiry, mark it **unverified**. No test may start on unverified capacity. Engineering will verify the flags, exact QA release and rollback state immediately before each agreed window.

[Comprehensive tracker](FEATURE_COMPLETION_TRACKER.md) · [Professional and commercial review details](FOUNDER_EXTERNAL_ACCEPTANCE.md)
