# Remaining implementation execution queue — 2026-12-14

Snapshot from FEATURE_COMPLETION_TRACKER.md; refresh against HEAD before editing. **Reviewed rows: 815/815. Documented implementation: 752/815 (92.3%). Hosted acceptance: 61/815 (7.5%). Release-ready: 0/815.**

Do not treat this queue as implementation or acceptance evidence. No tracker credits awarded. Continue independent local work while approval-bound items wait. Preserve existing gates, production, financial rules and private data. No spending or provider activation. Reconcile integration and QA branches before any separately approved deployment.

## Execution order

1. Local product gaps: F03 adult identity enforcement and authorization matrix; F08 completion semantics; F12 notification matrix; F17 retention; F22 and F31 remaining interface states and accessibility. Inspect existing code and tests before changing; group shared fixes and run focused regressions.
2. Hosted acceptance candidates: F13 discovery, F14/F19 protected media, F16/F17 attendance and recording, F29 infrastructure, F30 security. Prepare exact synthetic test cases, prerequisites and cleanup; execute only within existing approval boundaries.
3. Approval-dependent policy: F06 qualified educational content, F15 sponsor settlement, F21 insurance, F24/F27 commercial Spotlight, F28 Stripe v2 parity, F30 destructive deletion. Do not invent policies or count placeholders. Continue other work instead of stopping.
4. Run consolidated regression, typecheck, build, migration replay and tracker check after coherent batches; record exact evidence and separate hosted/release counts. Do not award credit for this document.

## Exact open rows by area

### F03 (2)

- F03-a733d3d3c3 — Audit and implement — Adult-only launch, with youth functionality remaining disabled: Authoritative enforcement is unresolved for direct Auth signup and first-time OAuth identities. Review an Auth hook or an identity-bound post-OAuth completion flow before enforcing.
- F03-505b5d824a — Require an account for — Other personalized or transactional functionality: Finish the remaining per-surface public/authenticated matrix.

### F06 (2)

- F06-7052ae1771 — Goal-relevant educational tips: Hosted desktop editor and independent mobile reviewer, member visibility, and withdrawal verified. Real qualified subject content remains open.
- F06-bc8193069a — Educational tips should explain concepts such as normal weight fluctuations, muscle density, recovery, consistency and non-scale progress without making unsupported health claims: Qualified authorship and actual reviewed educational material remain open.

### F08 (1)

- F08-4489bcba38 — Automatically log qualifying completed platform workouts, live classes, private sessions and program activities: Verified workout and live-class completion beyond recorded playback marks or entry remains open.

### F12 (1)

- F12-b516373430 — Appropriate email notifications: Verify full event and channel matrix against approved lead times and Resend settings.

### F13 (4)

- F13-304ae1a33d — Perform a comprehensive visual and functional review across — On-demand workouts: No overflow or anonymous navigation failure at 390 and 1280 pixels on QA. Full interactive filters, accessibility and authenticated audience acceptance remain open.
- F13-e5351f7bbe — Perform a comprehensive visual and functional review across — Live classes: No overflow or anonymous navigation failure at 390 and 1280 pixels on QA. Full interactive filters, accessibility and authenticated audience acceptance remain open.
- F13-99cc608eb9 — Perform a comprehensive visual and functional review across — Trainer discovery: No overflow or anonymous navigation failure at 390 and 1280 pixels on QA. Full interactive filters, accessibility and authenticated audience acceptance remain open.
- F13-3f42598528 — Perform a comprehensive visual and functional review across — Trybes: No overflow or anonymous navigation failure at 390 and 1280 pixels on QA. Full interactive filters, accessibility and authenticated audience acceptance remain open.

### F14 (1)

- F14-f4c595e0b9 — Ensure pending, rejected, private or unauthorized videos cannot be accessed through raw media URLs or alternative playback routes: Hosted protected Bunny segment and direct URL matrix remains under separate approval.

### F15 (1)

- F15-bc0c63d012 — Live-class water-break sponsorships — Live sponsorship revenue reconciliation uses verified proceeds and a founder-approved revenue policy separately from live admission: Draft policy only. Verified sponsor proceeds, fee attribution, reconciliation and settlement remain pending founder approval and implementation.

### F16 (1)

- F16-6121d74ee8 — Attendance verification: Two distinct signed QA joins recorded. Simultaneous presence, reconnect and financial acceptance remain open.

### F17 (2)

- F17-c7d8d94eea — Protected playback: Verify private provider play, expiry and foreign denial under separately approved provider windows.
- F17-22b9d8936c — Appropriate retention controls: Unified record-class retention and provider evidence.

### F19 (1)

- F19-2ff973ccf2 — Raw storage and CDN access denial: Unsigned fixture URLs denied. Entitled playback and full raw URL matrix remain open.

### F21 (1)

- F21-e0edfd8bea — Assess practical requirements, affordability and implementation implications. Obtain founder approval of the final insurance policy before enforcing it: Founder and qualified reviewer settle coverage, jurisdictions, affordability, evidence, expiration, exceptions and effective date before enforcement.

### F22 (3)

- F22-d4ee64847e — Provide a cohesive Creator Studio experience comparable in usability to established creator platforms while remaining focused on fitness businesses: Validate complete trainer workflows and usability with consistent desktop and mobile navigation.
- F22-be46a22b1f — Preserve and complete — Spotlight: Complete content workflow, including hosted moderation and provider-dependent eligibility.
- F22-0d0dca4c79 — Include appropriate — Appropriate empty states: Complete remaining authenticated, restricted and provider-dependent surfaces and their hosted acceptance.

### F24 (3)

- F24-66bda4142a — Preserve Spotlight as part of the approved launch scope: Paid fulfillment, conversion and separate hosted approval remain open.
- F24-0bb1f546ae — Include appropriate — Campaign management: Hosted schedule and revocation acceptance, paid campaign fulfillment and approved terms remain open.
- F24-88588ca33c — Spotlight revenue remains 100% Tryumph: Verify recognition and allocation when the separately approved commercial flow is available.

### F27 (1)

- F27-ee6a0a64a4 — Preserve the following compensation model — Spotlight revenue: 100% Tryumph: Commercial terms and paid campaign infrastructure are prerequisites.

### F28 (8)

- F28-6741fabb03 — Accounts v2 migration requirements: Resolve documented Account Link shape and prove approved sandbox parity.
- F28-7da83c89e0 — Existing connected account compatibility: Resolve documented Account Link shape and prove approved sandbox parity.
- F28-5319b958dd — Account verification: Authorized Stripe Accounts v2 acceptance and v1 parity before any cutover.
- F28-857b6e7c9c — Capability requirements: Authorized Stripe Accounts v2 acceptance and v1 parity before any cutover.
- F28-b17fbb02d6 — Account lifecycle handling: Authorized Stripe Accounts v2 acceptance and v1 parity before any cutover.
- F28-d73267ab0d — Existing financial ledger compatibility: Authorized Stripe Accounts v2 acceptance and v1 parity before any cutover.
- F28-37e9cf5c27 — Migration and rollback risks: Separate approved sandbox parity covering old and new IDs, onboarding, capabilities and transfer/reversal/payout; prove routing rollback. No production activation without approval.
- F28-2cfad89096 — Preserve existing verified sandbox behavior and avoid regressing working payment functionality: Separate approved sandbox parity covering old and new IDs, onboarding, capabilities and transfer/reversal/payout; prove routing rollback. No production activation without approval.

### F29 (11)

- F29-7d9ea45b64 — Preserve and complete existing integrations and infrastructure, including — Stripe and Stripe Connect: Complete approval-bound sandbox purchase/attendance/transfer/refund/dispute/portal matrix and separately prove live Connect eligibility.
- F29-25bf6a1d98 — Preserve and complete existing integrations and infrastructure, including — LiveKit: Separate approval for private and paid live matrix plus trainer-only recording; use existing project within credit allowance.
- F29-0478efc443 — Preserve and complete existing integrations and infrastructure, including — Bunny.net: Bunny protected playback window and a dedicated QA recording path before approval.
- F29-ba3fb62b3b — Preserve and complete existing integrations and infrastructure, including — Existing recording infrastructure: Bunny protected playback window and a dedicated QA recording path before approval.
- F29-c87fb2122e — Preserve and complete existing integrations and infrastructure, including — Existing advertising integrations: Confirm approved sponsor/provider contract and privacy design, then exercise signed synthetic recognized revenue.
- F29-48eb06939e — Preserve and verify — Protected video playback: Unsigned fixture URLs denied. Entitled playback and full raw URL matrix remain open.
- F29-5aecbd0ff5 — Preserve and verify — Unauthorized raw CDN access denial: Unsigned fixture URLs denied. Entitled playback and full raw URL matrix remain open.
- F29-76d753cb7c — Preserve and verify — LiveKit two-participant attendance: Approved hosted capacity and recovery evidence.
- F29-302acc0510 — Preserve and verify — Recording import and recovery: Approved hosted capacity and recovery evidence.
- F29-0f796a35c2 — Preserve and verify — Contact and support email delivery: Separate QA Resend binding and controlled one-address Contact acceptance.
- F29-610f777e23 — Preserve and verify — Backup and restore: Approve and perform the hosted database and private Storage restore drill on an independently validated target. The local drill does not use hosted backups.

### F30 (6)

- F30-fd0d348010 — Complete and verify — Server-side authorization: Complete candidate-level hosted negative role matrix without relaxing safeguards.
- F30-a79bab4d33 — Complete and verify — Private media and file access: Finish authorized media provider, scanning and entitlement acceptance.
- F30-13f3284cd3 — Complete and verify — Sensitive information sharing and revocation: Prior hosted coach revocation passed. Verify goal summary revocation, full calendar matrix and separate photo sharing.
- F30-07d7c9bd0e — Complete and verify — Secure account and session management: Privileged hardening and full session lifecycle acceptance.
- F30-74fd8cccf3 — Complete and verify — Account deletion: Desktop intake/replay, founder hold, privacy and outsider checks passed. Mobile verified resume and updated owner status. Exact synthetic fixtures removed. Destructive fulfillment and policy approval remain open.
- F30-8bba40d800 — Do not weaken existing safeguards to make tests pass: Complete candidate-level hosted negative role matrix without relaxing safeguards.

### F31 (13)

- F31-2f47f3cf93 — Mobile-first responsive design: Verify the remaining authenticated and provider-dependent screens.
- F31-120ff598d2 — Accessible interface controls: Cross-route keyboard, contrast and assistive-technology acceptance.
- F31-ad568f9ab0 — Appropriate keyboard navigation: Cross-route keyboard, contrast and assistive-technology acceptance.
- F31-c667f6cd53 — Readable text and contrast: Cross-route keyboard, contrast and assistive-technology acceptance.
- F31-ed1ac1189c — Useful loading states: Complete remaining authenticated, restricted and provider-dependent surfaces and their hosted acceptance.
- F31-9dc77725f2 — Clear error messages: Complete remaining authenticated, restricted and provider-dependent surfaces and their hosted acceptance.
- F31-eacaaa59c6 — Consistent desktop and mobile behavior: Verify the remaining authenticated and provider-dependent screens.
- F31-0917ea9e4d — Excessive visible controls: Review remaining large forms and admin routes.
- F31-357fce4769 — Horizontal overflow: Verify the remaining authenticated and provider-dependent screens.
- F31-631834501b — Cluttered interfaces: Verify the remaining relevant complex screens at narrow widths.
- F31-15ee78b788 — Placeholder buttons: Confirm every shipped entry point has working actions or a clear disabled state.
- F31-fe1f9ad1cd — Unfinished user-facing screens: Complete the remaining tracker requirements and verify hosted routes.
- F31-8cac374ad6 — Use reasonable, reversible design decisions independently within the established Tryumph design direction: Maintain the design pattern as the remaining workflows are completed.
