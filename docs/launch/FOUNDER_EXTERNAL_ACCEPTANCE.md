# Founder decisions for external launch acceptance

The approved January 1 scope is the full product. The free-core column below describes a contingency for an explicitly approved release limited to free accounts, verified public workouts and free community tools. The contingency excludes paid services and provider features whose safety has yet to be demonstrated. A technically safe deferral protects an inactive feature. It does not remove a launch commitment. [Approved scope](MASTER_PRODUCT_REQUIREMENTS.md#35-full-january-1-launch-scope)

The proposed authorizations cost $0 in new spending. Existing allowance must be verified before use, including remaining trial credits and expiration. Pricing, insurance premiums, legal fees and capacity after a trial are unverified. If a step requires a purchase, upgrade, auto-recharge or live payment, stop and bring back the actual quote and decision. Engineering handles fixture setup, evidence, reconciliation and cleanup. Provider keys and personal information stay out of the packet.

The December 17 Option A directions are recorded in [the founder decision record](FOUNDER_DECISIONS.md#option-a-decisions-recorded-december-17-2026). This packet now tracks the remaining professional and operational approvals. A policy direction alone does not authorize a hosted test.

## Session 1 — Approve bounded QA checks

### A. Verify video privacy and recording

**Decision in plain English.** Approve proving that only eligible viewers can play published or member videos, and separately approve a short synthetic test of the classroom and recording path.

**Recommendation.** Authorize two bounded windows after the gate-off QA rollout. First use the existing private Bunny fixture and test playback and denial. Keep publishing closed for any library with an unproven raw-access boundary. Later authorize one private trainer-only recording after the isolated room, output and allowance are verified. Alternative is a publication and recording hold until capacity and isolation are available. Never use the public or production library as a substitute.

**Costs and risks.** The proposed playback uses existing credit and a short clip. A recording additionally consumes LiveKit, private storage and Bunny import capacity. Actual allowance and expiry must be verified before either window. Risks include public leakage through media URLs, recorded member tracks, and a duplicate provider import. Reuse the existing fixture and keep the recording gate off between tests.

**Free-core impact.** The raw-access and approval boundary **blocks any public video release** served from an affected library or using the same unverified raw-delivery boundary. Protected paid/member playback can stay off if the separately verified public library is safe. Free live rooms also require attendance and admission evidence if included in the contingency. Paid/private LiveKit and recordings can remain disabled for the narrower scope.

| Requirement | Exact acceptance still needed | Can remain gated in free-core |
| --- | --- | --- |
| `F14-f4c595e0b9` Pending, rejected, private or unauthorized video access | Prove direct and alternative playback denial for pending, rejected, private and unauthorized fixtures. Verify published public playback and entitled protected playback through their respective routes. | Protected playback yes. Public library approval and raw-access boundaries no. |
| `F19-2ff973ccf2` Raw storage and CDN access denial | Earlier unsigned checks cover some URLs. Prove playlist, segment, direct file, embed/player and Storage denials where applicable, authorized playback advancing, unrelated-account denial and token expiry. | Yes for the paid or member program surface if no shared public leak remains. |
| `F29-5aecbd0ff5` Unauthorized raw CDN access denial | Repeat the complete direct URL matrix on the actual approved library, including the missing segment denial. Distinguish an HTTP 200 embed with an internal player denial from successful playback. | Only for an isolated inactive library. |
| `F29-0478efc443` Bunny integration | Verify protected playback and expiry with the gated QA configuration, confirm library identity and available capacity, and verify the dedicated import destination before testing recording. | Protected playback and import yes. Safe public playback no. |
| `F29-25bf6a1d98` LiveKit integration | Verify simultaneous presence, reconnect, private and paid attendance boundaries in separate authorized windows and trainer-only capture. Keep billing paused for the attendance-only case. | Paid/private and recording yes. Free live classes require verified attendance and access if offered. |
| `F29-ba3fb62b3b` Recording infrastructure | Pin one QA-only room, trainer, observer and private destination. Verify trainer tracks only, private-room and member capture denial, signed completion, retry/replay, authorized import, independent review and private playback. Clean up the exact fixture and restore gates. | Yes. |

[Exact provider windows and evidence](PROVIDER_ACCEPTANCE_APPROVALS.md)

### B. Verify that private data can be recovered

**Decision in plain English.** Approve restoring a synthetic backup into a separate disposable destination so a damaged database or missing file can be recovered without overwriting the working service.

**Recommendation.** Authorize one disposable no-new-cost target containing only synthetic rows and object bytes. Alternative is to delay any public release relying on stored private data until an approved destination is available. A local SQL restore is useful preparation and leaves the hosted file restore open.

**Costs and risks.** Potential destination capacity, storage and egress usage require verification. The principal risks are accidentally targeting the active database and exposing restored private objects. The restore destination must be verified independently.

**Free-core impact.** **Blocks release of a data-bearing core** until recovery evidence exists for the data and storage it will actually keep. There is no safe feature gate for recovery of data already collected.

**`F29-610f777e23` acceptance.** Restore the hosted QA database backup and private Storage object bytes plus metadata into the approved target. Compare applied ledger, fixture counts and checksums. Verify owner access, anonymous and unrelated-member denial, correct region/target and exact cleanup. [Restore drill](PROVIDER_ACCEPTANCE_APPROVALS.md#backup-and-restore-drill)

### C. Prove Stripe compatibility and payment safety

**Decision in plain English.** Approve testing that newly onboarded and previously linked trainers can be paid correctly without duplicating their Stripe accounts or altering historical balances.

**Recommendation.** Start with read-only sandbox parity for the same existing test ID, then separately authorize one new synthetic v2 trainer and the scoped financial matrix. Keep the verified v1 sandbox route available and v2 production routing off until parity and rollback are proven. Alternative is to hold paid launch features behind closed gates. The founder previously declined a Stripe Support inquiry about Accounts v1 eligibility, and none is required for this step.

**Costs and risks.** Test-mode amounts are nominal. No live funds, processor fees, upgrades or new resources are authorized. Unverified live eligibility, duplicate connected accounts, duplicate charges or conflating a transfer with a bank payout are release risks.

**Free-core impact.** Neither requirement blocks a genuinely payment-disabled core. Keep checkout, wallet funding, paid admission, paid programs, recurring memberships, automatic transfers and recovery disabled or outside the release until tested.

| Requirement | Exact acceptance still needed |
| --- | --- |
| `F28-2cfad89096` Sandbox parity and rollback | Verify a new v2 recipient and existing v1 ID, hosted onboarding, eligibility, verification and restricted/closed capabilities. Verify signed thin/snapshot events, duplicate handling, transfer, reversal and payout parity on the same IDs. Rehearse switchback and compare ledgers and readiness. |
| `F29-7d9ea45b64` Stripe and Connect | Run the approved sandbox matrix for purchase, attendance, refunds, disputes, transfers, payouts and Billing Portal. Verify admission and entitlements, fee-adjusted splits, limits and retry idempotency. Separately establish live Connect eligibility before any proposed production activation. |

[Accounts v2 plan](STRIPE_ACCOUNTS_V2_PLAN.md) · [Sandbox acceptance packet](PROVIDER_ACCEPTANCE_APPROVALS.md#stripe-payment-and-attendance-sandbox)

## Session 2 — Decide commercial and policy boundaries

### D. Approve sponsorship and Spotlight terms

**Decision in plain English.** Decide what sponsors and trainers are paying for and how verified receipts become advertising revenue.

**Recommendation.** Keep ad delivery and paid Spotlight off until the commercial terms and privacy review are approved. Keep Spotlight drafting available to eligible trainers. Preserve 100% Tryumph for Spotlight, and preserve the existing approved community and other revenue rules. Apply the approved 50/50 live sponsorship split after applicable fees and before hosting. Review provider fee attribution, eligible evidence and reversals before connecting any provider or payment path. Alternatives are a later paid launch window or an expressly approved limited sponsored pilot with reviewed contracts and only synthetic QA evidence before release.

**Costs and risks.** Contract or privacy review may have an unquoted fee. Real payment processing, creative delivery and refunds could incur costs after approval. Risks are recognizing an impression as money, paying the wrong party, privacy leakage and committing to unapproved delivery or cancellation terms.

**Free-core impact.** Optional ads and paid Spotlight can remain disabled for an expressly approved payment-free core. The core would generate no revenue from those channels. The full January 1 scope still requires decisions and acceptance.

| Requirement | Exact acceptance still needed |
| --- | --- |
| `F15-bc0c63d012` Live water-break sponsor settlement | Use the approved separate live sponsor split. Approve provider terms and fee attribution, then verify actual proceeds, fees, eligibility, idempotency and reconciliation against a signed synthetic receipt. Preserve separation from live admission, including reversal or correction behavior. |
| `F24-66bda4142a` Paid Spotlight fulfillment | Approve prices, inventory, cancellation/refund, attribution and fulfillment terms. Prove paid campaign purchase, delivery, eligibility, conversion records and expiry in an approved test window. |
| `F24-88588ca33c` Spotlight allocation | Confirm recognized paid Spotlight proceeds are attributed entirely to Tryumph. Verify negative and replay cases and prove no trainer earning or transfer is created. |
| `F27-ee6a0a64a4` Spotlight compensation | Verify the same 100% Tryumph rule in financial reconciliation, including fees, refunds/reversals and durable reporting when the approved paid flow exists. |
| `F29-c87fb2122e` Advertising integration | Confirm the provider or direct-sponsor terms and privacy design. Exercise signed synthetic recognized revenue, eligible delivery and denial outside defined placements. Verify separation from community ads and zero settlement from browser impressions alone. |

[Approved compensation](MASTER_PRODUCT_REQUIREMENTS.md#27-financial-rules-and-compensation) · [Advertising acceptance](PROVIDER_ACCEPTANCE_APPROVALS.md#contact-support-and-recognized-advertising)

### E. Assign qualified educational review

**Decision in plain English.** Choose who is qualified to write and independently review the health-adjacent guidance people see next to their goals.

**Recommendation.** Use a qualified existing reviewer if available and approve one clearly scoped sample set first. Keep real tips unpublished until authorship, review, evidence and withdrawal controls are established. Alternatives are a separately approved professional review quote or defer the educational content while leaving ordinary goal tracking available.

**Costs and risks.** An existing qualified reviewer may work within existing resources. External clinical or exercise-science review costs are unquoted. Inaccurate guidance or implied diagnosis can harm members. Exercise and clinical qualifications should match each topic.

**Free-core impact.** No, provided real tips remain unpublished and the interface makes no clinical claims. Private goal tracking can remain enabled after its own checks.

| Requirement | Exact acceptance still needed |
| --- | --- |
| `F06-7052ae1771` Goal-relevant educational tips | Supply qualified, approved real content; complete independent review and test member visibility, correct goal context and withdrawal. The earlier fixture verified the workflow. |
| `F06-bc8193069a` Education about weight, strength and recovery | Qualified reviewer signs off on actual material on weight fluctuations, muscle density, recovery, consistency and non-scale progress. Confirm evidence and language avoid unsupported health or diagnostic claims. |

[Qualified review packet](EXTERNAL_REVIEW_PACKET.md)

### F. Decide trainer insurance

**Decision in plain English.** The insurance direction is approved. Have a qualified reviewer establish which policies and proof qualify and when enforcement begins.

**Recommendation.** Have a qualified insurance adviser or broker and any necessary jurisdictional counsel confirm actual coverage and requirements. Approve the policy before enforcement. Alternatives are a reviewed limitation of trainer activities or holding affected trainer-hosted offerings until the decision. Existing trainer verification remains in effect.

**Costs and risks.** Premiums and advisory fees are unquoted and may affect trainer affordability. Unverified coverage can leave the company or a trainer exposed even for free activities.

**Free-core impact.** Conditional. If verified instructors are publishing workouts or hosting sessions, the answer depends on reviewed jurisdiction and coverage scope. Treat it as a blocker for affected activity until the reviewer clears it. A gate can hold that activity. Price alone does not remove coverage risk.

**`F21-e0edfd8bea` acceptance.** Approve coverage, eligible jurisdictions, affordability, accepted evidence, renewal and expiration handling, exceptions and effective date after qualified review. Build or enforce new restrictions only after that decision. [Review packet](EXTERNAL_REVIEW_PACKET.md)

### G. Approve retention and account deletion disposition

**Decision in plain English.** Review the approved proposed retention windows and sign off on applicable obligations, holds, exceptions and how verified deletion is fulfilled.

**Recommendation.** Approve the record-class matrix with a qualified privacy and legal reviewer. Continue confirmed request intake and reviewed case holds. Rehearse the gated fulfillment on synthetic fixtures after approval, with clear accountability and manual recovery. Alternatives are qualified approval for a documented manual process on a narrow release, or hold account collection until the process can meet applicable obligations. Do not authorize indefinite holds or destructive automation as a default.

**Costs and risks.** Counsel or privacy review and storage lifecycle controls may have unquoted costs. Deleting too early can invalidate financial, safety or audit records, while keeping excess data creates privacy exposure. Provider-held copies and backups can have different deletion paths.

**Free-core impact.** Recording retention is deferrable while recording is disabled and no new recordings are created. **Deletion fulfillment and existing data retention block a data-collecting core** unless a qualified reviewer approves a viable process. Intake alone does not establish fulfillment.

| Requirement | Exact acceptance still needed |
| --- | --- |
| `F17-22b9d8936c` Recording retention controls | Approve the recording record classes, ownership, storage destinations, access, expiry, exceptions and holds. Verify provider evidence and lifecycle behavior on a synthetic private object before enabling capture or automated deletion. |
| `F30-74fd8cccf3` Account deletion | Approve verified identity, session and access revocation, private object and provider disposition, shared-content handling, stable financial/audit references, holds and receipts. Rehearse replay, interruption and completion evidence with a synthetic case under separate approval. |

[Account deletion disposition](ACCOUNT_DELETION_FULFILLMENT.md) · [Qualified review packet](EXTERNAL_REVIEW_PACKET.md#account-deletion-disposition)

## Reply options

Approve only the decision groups you want to advance. Engineering can prepare the exact synthetic identities, windows, target hashes and stop conditions for A–C after gate-off QA preflight. D–G need the remaining commercial terms, professional decisions or evidence before restricted activation. An optional free-core contingency needs a separate explicit scope decision and the core blockers identified above still apply.
