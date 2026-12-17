# Remaining requirement acceptance criteria

This baseline records the exact outstanding criteria for the 32 partial rows at `b1e4cdc`. Use the [completion tracker](FEATURE_COMPLETION_TRACKER.md) for current status. The [provider approval packet](PROVIDER_ACCEPTANCE_APPROVALS.md) defines the authorized boundaries for hosted work.

## Local interface and workflow verification

Use seeded owner-scoped browser fixtures first. Keep deployed and provider-dependent acceptance separate.

- **F22-0d0dca4c79** Include appropriate — Appropriate empty states. Complete remaining authenticated, restricted and provider-dependent surfaces and their hosted acceptance.
- **F31-2f47f3cf93** Mobile-first responsive design. Verify the remaining authenticated and provider-dependent screens.
- **F31-120ff598d2** Accessible interface controls. Cross-route keyboard, contrast and assistive-technology acceptance.
- **F31-ed1ac1189c** Useful loading states. Complete remaining authenticated, restricted and provider-dependent surfaces and their hosted acceptance.
- **F31-9dc77725f2** Clear error messages. Complete remaining authenticated, restricted and provider-dependent surfaces and their hosted acceptance.
- **F31-eacaaa59c6** Consistent desktop and mobile behavior. Verify the remaining authenticated and provider-dependent screens.
- **F31-0917ea9e4d** Excessive visible controls. Review remaining large forms and admin routes.
- **F31-357fce4769** Horizontal overflow. Verify the remaining authenticated and provider-dependent screens.
- **F31-631834501b** Cluttered interfaces. Verify the remaining relevant complex screens at narrow widths.
- **F31-15ee78b788** Placeholder buttons. Confirm every shipped entry point has working actions or a clear disabled state.
- **F31-fe1f9ad1cd** Unfinished user-facing screens. Complete the remaining tracker requirements and verify hosted routes.

## Stripe compatibility and provider parity

Local assessment is available against the pinned contract. Actual platform eligibility, provider behavior, financial parity and rollback require a scoped sandbox approval.

- **F28-6741fabb03** Accounts v2 migration requirements. Pinned Endive request and response shapes are confirmed in official docs and offline contract tests. Tryumph recipient eligibility and successful Account Link creation require separately approved sandbox parity.
- **F28-7da83c89e0** Existing connected account compatibility. Pinned Endive request and response shapes are confirmed in official docs and offline contract tests. Existing v1 account IDs and behavior still require separately approved sandbox parity.
- **F28-2cfad89096** Preserve existing verified sandbox behavior and avoid regressing working payment functionality. Separate approved sandbox parity covering old and new IDs, onboarding, capabilities and transfer/reversal/payout; prove routing rollback. No production activation without approval.
- **F29-7d9ea45b64** Preserve and complete existing integrations and infrastructure, including — Stripe and Stripe Connect. Complete approval-bound sandbox purchase/attendance/transfer/refund/dispute/portal matrix and separately prove live Connect eligibility.

## Media, attendance and infrastructure

Separate approval required for protected provider playback and raw-denial tests, paid/private LiveKit and recordings, and restoration into an isolated target within the existing allowance.

- **F14-f4c595e0b9** Ensure pending, rejected, private or unauthorized videos cannot be accessed through raw media URLs or alternative playback routes. Hosted protected Bunny segment and direct URL matrix remains under separate approval.
- **F19-2ff973ccf2** Raw storage and CDN access denial. Unsigned fixture URLs denied. Entitled playback and full raw URL matrix remain open.
- **F29-25bf6a1d98** Preserve and complete existing integrations and infrastructure, including — LiveKit. Separate approval for private and paid live matrix plus trainer-only recording; use existing project within credit allowance.
- **F29-0478efc443** Preserve and complete existing integrations and infrastructure, including — Bunny.net. Bunny protected playback window and a dedicated QA recording path before approval.
- **F29-ba3fb62b3b** Preserve and complete existing integrations and infrastructure, including — Existing recording infrastructure. Bunny protected playback window and a dedicated QA recording path before approval.
- **F29-5aecbd0ff5** Preserve and verify — Unauthorized raw CDN access denial. Unsigned fixture URLs denied. Entitled playback and full raw URL matrix remain open.
- **F29-610f777e23** Preserve and verify — Backup and restore. Approve and perform the hosted database and private Storage restore drill on an independently validated target. The local drill does not use hosted backups.

## Commercial and advertising decisions

Obtain approved Spotlight fulfillment terms and sponsor settlement policy, then request bounded financial and advertising acceptance. Keep paid and delivery gates off.

- **F15-bc0c63d012** Live-class water-break sponsorships — Live sponsorship revenue reconciliation uses verified proceeds and a founder-approved revenue policy separately from live admission. Draft policy only. Verified sponsor proceeds, fee attribution, reconciliation and settlement remain pending founder approval and implementation.
- **F24-66bda4142a** Preserve Spotlight as part of the approved launch scope. Paid fulfillment, conversion and separate hosted approval remain open.
- **F24-88588ca33c** Spotlight revenue remains 100% Tryumph. Verify recognition and allocation when the separately approved commercial flow is available.
- **F27-ee6a0a64a4** Preserve the following compensation model — Spotlight revenue: 100% Tryumph. Commercial terms and paid campaign infrastructure are prerequisites.
- **F29-c87fb2122e** Preserve and complete existing integrations and infrastructure, including — Existing advertising integrations. Confirm approved sponsor/provider contract and privacy design, then exercise signed synthetic recognized revenue.

## Qualified review and policy

Published educational material needs qualified authorship and independent review. Coverage and record-class retention and destruction need approved policies before implementation or enforcement.

- **F06-7052ae1771** Goal-relevant educational tips. Hosted desktop editor and independent mobile reviewer, member visibility, and withdrawal verified. Real qualified subject content remains open.
- **F06-bc8193069a** Educational tips should explain concepts such as normal weight fluctuations, muscle density, recovery, consistency and non-scale progress without making unsupported health claims. Qualified authorship and actual reviewed educational material remain open.
- **F17-22b9d8936c** Appropriate retention controls. Unified record-class retention and provider evidence.
- **F21-e0edfd8bea** Assess practical requirements, affordability and implementation implications. Obtain founder approval of the final insurance policy before enforcing it. Founder and qualified reviewer settle coverage, jurisdictions, affordability, evidence, expiration, exceptions and effective date before enforcement.
- **F30-74fd8cccf3** Complete and verify — Account deletion. Desktop intake/replay, founder hold, privacy and outsider checks passed. Mobile verified resume and updated owner status. Exact synthetic fixtures removed. Destructive fulfillment and policy approval remain open.

## Deferred scope

`F23-625672b287` requires centralized Tryumph merchandise to remain deferred. The product specification expressly postpones this store. Completing the store would change approved scope and would need founder-approved fulfillment, commercial and payment terms. The gated route and independent trainer storefronts are separate.
