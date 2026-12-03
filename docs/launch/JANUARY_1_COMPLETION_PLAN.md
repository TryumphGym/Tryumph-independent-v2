# January 1, 2027 launch completion plan

**Current decision: NO-GO.** This is the December 3 audit and operating plan for [the master mission](MASTER_QA_MISSION.md). Use this page as the current founder checklist. Dated reports remain evidence from their respective runs. A local test, mock, unpaid checkout, or provider configuration is evidence for that specific check.

## Audit evidence verified on December 3

- All 423 automated tests and 32 local browser checks passed across desktop and mobile Chromium, Firefox and WebKit. Typecheck, local Worker build and isolated migration replay passed. Lint reported zero errors and 74 warnings. The dependency audit reported zero vulnerabilities.
- A local database snapshot was restored into a separate PostgreSQL test instance. The synthetic row and owner-only access survived. Hosted database and private object restore evidence remains open.
- All 10 hosted synthetic role checks passed against the current QA Worker. Each fixture authenticated as its assigned identity, landed in the expected area, and reached or was denied HQ as appropriate.
- In a rollback-only QA database test, the synthetic owner could read both a new goal and a workout. A different member and the synthetic founder could read neither. No goal or workout fixture persisted. The QA catalog has migration 0082 and zero public tables with RLS disabled.
- GitHub PR 12 is still open. The QA branch already implements the private goals and separate workout log through its owner-only tables. Review that PR against the QA implementation as part of release integration. No branch was merged.
- A read-only Cloudflare check found Worker version `510fa2a5-5890-495e-ba7a-163c62a88a29` serving the configured production Worker. The deployment annotation had no full Git SHA. Origin-to-release mapping and source/schema agreement remain open.
- QA has Stripe and LiveKit bindings. The visible Worker secret names do not include a contact-mail or Bunny upload/embed key. This check does not establish Supabase SMTP configuration or what independent provider resources are available.

## Choose the January 1 release scope

**Recommended for the shortest founder handoff:** approve a free core launch if it meets the business goal. The candidate includes account and recovery, private member activity, discovery, verified trainer directory, text community and messages, founder operations and approved free content. Include free video only after its media access checks pass. Engineering must verify explicit server-side closures for excluded paid and recording paths, including direct requests and existing entitlements. Current QA flags alone do not close all group-token and private-deposit purchase paths.

If selling $5 group classes or private coaching on day one is essential, keep their end-to-end payment and provider gates mandatory. Approval of the paid scope must identify exactly which sale paths are included. Memberships, paid programs, ad monetization and recordings require their own acceptance before enablement. Any previously purchased rights, existing billing, support/refund obligations and records must be preserved under either scope.

## Six acceptance gates

| Gate | Scope and finish condition | Current evidence and remaining work |
| --- | --- | --- |
| 1. Accounts and private data | AUTH, MEMBER, MESSAGES, ADMIN. Deliver signup and reset to controlled inboxes, verify login/logout and secure sessions, owner-only goals/workouts, accepted-friend and trainer-inquiry rules, direct API denials and founder-only admin. | Hosted synthetic role login/HQ checks and QA owner-only goal/workout SQL evidence. Email delivery and full hosted privacy and moderation journeys remain open. |
| 2. Core product | TRAINER, MEMBER, COMMUNITY, STUDIO, STORE and free PROGRAMS. Verify supported desktop/mobile journeys, trainer eligibility and expiry, discovery/history, Trybe visibility and text moderation, scoped notifications, free program access and preserved store links. | Code and automated checks exist. Finish representative hosted member/trainer/admin journeys, adverse-role tests, accessibility and failure recovery. |
| 3. Media and recording | VOD, protected program assets and recordings if included. Verify an approved synthetic upload, rejection of pending content, playback, raw CDN/Storage denial, revoked access and retention. For recording also verify Egress, private R2, import queue/dead letters and Bunny approval. | Private provider acceptance remains open. Enable only the portions with isolated credentials and evidence. Recording is a deferral candidate. |
| 4. Paid routes and attendance | LIVE, PRIVATE, paid PROGRAMS and MEMBERSHIPS only where included. Require real sandbox success, failure, refund/dispute, replay and split evidence for each released money path. For live/private, prove authorized multi-party admission and attendance, then one debit or balance attempt and safe access unlock. Confirm payout reconciliation, safe operator controls and live Connect compatibility where trainer sales are enabled. Excluded paths require direct-route denial. | Signed Stripe receipts and replay, Express QA payout readiness, matched QA publishable key and one signed join all passed. No sandbox settlement, hosted two-party admission, money-triggering attendance, provider payouts or missed-event replay has been accepted. Shared LiveKit remains attendance-only. Live-mode Accounts v1 is a separate gate. |
| 5. Operations and recovery | OPS. Match the production origin, Worker version, source SHA and schema read-only. Compare deployment candidate and migration order. Rehearse backup and restore of database and required private objects in isolation. Demonstrate safe feature shutdown, monitor alerts and rehearse Worker rollback or forward repair without losing records. | QA Worker and independent database are established through 0082. Production source/schema provenance and restore proof remain open. A successful isolated migration replay is separate from a backup restore. |
| 6. Policy and go/no-go | Publish approved privacy, terms, health/content, support/cancellation and moderation information for what ships. Check access and commercial terms appropriate to the approved scope. Founder signs off on the evidence, deployment/rollback and specific production actions. | Approval pending. Release only when every applicable gate passes and deferrals have verified closures. An unresolved critical security, privacy, recovery or money issue means NO-GO for the affected scope. |

## Engineering I can run independently

- Maintain the evidence matrix, run clean builds, automated tests, hosted nonfinancial journeys, scope/permission checks and local provider simulations. Fix verified defects on the QA branch and push the results. After scope approval, add or verify explicit server gates and smoke-test every deferred entry point.
- Compare the read-only production catalog and deployment provenance using existing authorized access. Prepare the migration and backup/restore rehearsal using approved isolated capacity, then produce the exact release and rollback commands. Escalate only missing access or a resource or cost decision.
- Prepare controlled-email, private-media and optional sandbox scenarios so they run once the required provider configuration exists. Keep production operations and sandbox payment execution outside this authorization until approved.

## Founder configuration in one setup session

**45–75 minutes active for the core scope.** I’ll prepare the exact dashboard targets and binding names before the session. Completed Supabase/Cloudflare identity and redirect setup, Stripe sandbox keys and webhooks, Connect onboarding, QA publishable key and the LiveKit attendance destination do not need to be repeated.

1. Confirm a controlled QA inbox and an existing verified mail sender. If required, enter QA-only SMTP credentials in Supabase Auth and the approved QA contact-mail binding in Cloudflare. Use an existing approved sender. If DNS or a paid service is required, bring it to the approval decision.
2. If free video is in launch scope, confirm an existing safe test library and enter only its QA upload/embed credentials. Keep protected video and recording gated until the corresponding media checks pass. If no suitable library is available without spending, decide whether to exclude video from the candidate or move the date.
3. Only if engineering cannot already read them, grant read-only deployment/backup provenance access or share the reviewed Worker-to-commit and backup evidence. Keep secrets in the provider dashboards.

**Add 25–50 minutes in the same session for paid scope if applicable.** Configure the sandbox Billing Portal only if recurring sales are included. Confirm the authorized sandbox test envelope and a provider/network route for the second synthetic participant if the hosted test runner still cannot connect. Existing Stripe sandbox destinations and the linked trainer stay in place. Allow **10–20 minutes more only if a short own-browser join is the remaining way to verify two-party admission**.

## Decisions and approvals in two sessions

- **Setup session, 15–30 minutes active.** Choose the launch scope and approvable deferrals, approve applicable policies once ready, and approve any exact sandbox payment scenarios, backup resource, access grant or security-sensitive changes required. Existing prohibitions on live money, new spend, DNS changes, production writes and enabling production Accounts v1 remain in force unless separately authorized.
- **Release session, 20–35 minutes active.** Review the six gate results and approve the exact production commit, migration/deploy sequence, allowed feature flags and rollback authority. This is one go/no-go review. Any separate production, commercial or DNS action is an explicit item in that approval, conditional on accepted evidence.

**Founder total:** about **80–140 minutes active across two sessions** for the core proposal, including setup decisions. Paid scope adds **25–70 minutes** depending on dashboard and browser needs. Policy drafting/review, provider wait time, and any account recovery are extra if needed. No founder-run full regression suite is expected.

## External dependencies and time budget

| Dependency | Needed when | Exit if unavailable by freeze |
| --- | --- | --- |
| Verified SMTP sender, controlled inbox and delivery logs | Public account launch and recovery | NO-GO for public signups until delivery works. |
| Fresh deployment credentials/provenance and isolated database/object restore capacity | Either release scope | NO-GO if we cannot prove a safe deploy and restore. Existing capacity only unless separately approved. |
| Private Bunny QA credentials and suitable assets | Any released VOD or protected asset path | Exclude the affected paths with verified access controls, or move the date if essential. |
| Stripe live Connect compatibility or approved Accounts v2 work, hosted sandbox test authorization and a working second LiveKit client | Paid trainer onboarding, live or private sales, as applicable | Keep paid scope closed if these gates do not pass. Existing QA delivery and credit allowance remain usable for approved tests. |
| Current legal/commercial and moderation review | Applicable public or paid features | Block the affected scope pending approval. Avoid buying services without authorization. |

Engineering estimate from scope confirmation and available access: **4–7 working days** for core, **8–14 working days total** for a scoped paid candidate if the existing integrations work. A required Accounts v2 migration, material security fix, unavailable restore capacity, or external feedback can move the date. Estimates exclude provider and founder waiting time. Proposed checkpoints are **December 10** for scope and access, **December 22** for acceptance and scope freeze, and **December 29** for the go/no-go review, all Central time. If a gate fails at freeze, defer only with an approved smaller scope and verified containment. Otherwise move the launch.

## Defer candidates

Keep nutrition, youth/homeschool, central and Tryumph-sourced merchandise, commercial research/data monetization, paid Spotlight, internal outreach, community photos and community ads, and sponsor settlement off. Recording/import, optional memberships, native paid programs and related PDF or premium assets can also wait if excluded from January 1 and existing rights remain intact. Existing affiliate/store links can be tested without launching central merchandise. No new feature enters the January 1 plan unless it closes a listed gate.

**Finish line:** one pinned candidate, the six gate results, a verified closure for each deferral, a rehearsed recovery path, and a signed approval for precisely the release scope. After one targeted rerun for fixes, unresolved release-critical failures become a scope or date decision.
