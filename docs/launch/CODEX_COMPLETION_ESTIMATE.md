# Full-scope completion estimate — December 4, 2026

The earlier 20–30 engineering-day estimate was conventional planning. The following is a conditional forecast in focused Codex hours plus elapsed calendar ranges. January 1 remains a launch target with the existing full-scope acceptance gates. A completion window means ready for release approval.

## Observed throughput

- A clean full regression took 119 seconds for 451 cases and the subsequent expanded regression took 101 seconds for 453 cases. Focused SQL and UI suites took seconds to a few minutes during normal runner load. Earlier overlapping runs hit PGlite setup timeouts, so DB suites are serialized.
- Two repeatable hosted social checks took 6.6 seconds once synthetic accounts and proxy access were in place. Local desktop and mobile onboarding tests took 47 seconds with startup. Initial browser and network errors required diagnostics and reruns.
- Parallel ownership delivered isolated program, recording and playback fixes in one sprint. Shared SQL, integration builds, hosted fixtures and release approvals still require coordination. An agent has hit usage limits during delegated work. No verified allowance or sustainable daily rate is available, so weekly throughput below is an explicit scenario assumption.
- This evidence calibrates test and repair cadence on existing code. Larger work such as private admissions, calendar consent, coaching access revocation, sensitive tracking, Spotlight, and v2 provider parity has not yet produced end-to-end timings.

| Scenario | Active Codex engineering | Hosted verification, additional Codex time | Founder active | Provider waiting | External legal / clinical review | Calendar completion |
| --- | --- | --- | --- | --- | --- | --- |
| Optimistic | 30–42 h | 10–14 h | 3–5 h | 3–8 calendar days | 5–10 calendar days | Dec 27–Jan 1 |
| Realistic | 52–72 h | 16–24 h | 5–8 h | 7–18 calendar days | 10–20 calendar days | Jan 11–Feb 5 |
| Conservative | 72–100 h | 24–36 h | 7–12 h | 14–35+ calendar days | 15–35+ calendar days | Feb 8–Apr 9, or later if approvals or capacity remain unavailable |

Engineering hours count implementation, local verification, debugging and release preparation. Hosted hours count active work preparing isolated fixtures, running real provider/browser cases, checking durable state and rerunning failures. They exclude waiting time and are not counted twice. Founder hours exclude provider queues and reviewer work. Provider and review estimates are elapsed time from their respective requests and can overlap engineering and each other.

The optimistic case needs about 16–20 focused Codex hours per week including hosted verification, promptly available review owners, free media capacity and no major provider rework. The realistic case assumes 12–16 focused hours per week after usage ceilings, coordination and interruptions. The conservative case assumes 8–12 hours per week, coordinator-only periods, and a provider or privacy retest cycle. These are effective root-session throughput assumptions, not a sum of unlimited agents. Recalibrate after two observed work blocks with start/end times and accepted cases. If fewer hours are available, recompute the finish rather than lowering acceptance standards.

## Realistic work estimate by dependency

| Lane | Active Codex hours | Evidence needed to retire the remaining work |
| --- | --- | --- |
| Community and shared activities | 14–20 | Private admissions and invite privacy, friendship and partner lifecycle, calendar permission boundaries, feed, moderation and hosted accessibility. |
| Coaching and member tracking | 12–16 | Scoped, auditable grant and revocation, private progress media and goal-specific histories, role denials and consent tests. |
| Marketplace and creator operations | 10–14 | Full creator and member flows, PDF/video/hybrid acceptance, Spotlight and real-source analytics without invented financial or ad policies. |
| Stripe, LiveKit and media engineering | 10–14 | Accounts v2 parity, failure recovery and webhook integration, recording and protected playback, while preserving existing ledgers and rollout gates. |
| Release engineering | 6–8 | Candidate, migration and secret inventory, hosted restore and rollback preparation, and the approval packet. |

The additional 16–24 hosted hours allocate 4–6 to community and private-member journeys, 6–9 to financial and live flows, 4–6 to media and recovery, and 2–3 to cross-browser release checks. The present evidence is a small sample. None of these estimates is a measured rate for unbuilt feature families.

## Critical path

1. In parallel, complete reversible community and tracking changes, privacy threat models, and local isolated Accounts v2 compatibility. Leave shared SQL and hosted fixture operations serialized.
2. Pin the QA code and migration list. Review restricted changes and approve a bounded QA rollout. Run hosted private admissions, consent/revocation, member privacy and accessibility journeys. Hosted acceptance must identify the exact code and schema.
3. In parallel, verify signed Bunny playback, private recording capacity, scanner/reviewer operation, restore capability and commercial prerequisites. Bunny trial capacity is time limited and HopStart remains pending. A capacity gap can delay acceptance.
4. After explicit approval, run v2 sandbox onboarding and existing-account parity, payments, entitlements, recordings and ledger reconciliation. Use official Stripe documentation and actual approved QA evidence. Escalate only a concrete platform restriction, including effect and alternatives.
5. Obtain independent privacy, recurring billing, advertising, consent and health-content review. Qualified clinical review is required for publishable health guidance. Dates assume named reviewers and usable feedback. If unavailable, the gate stays open and completion may move beyond the table.
6. Freeze the exact full-scope candidate, verify smoke and rollback, and hold a release approval checkpoint. January 1 is possible only in the optimistic scenario.

## Founder queue

- Approve the exact QA rollout, then the separately bounded sandbox checklist. The engineering team prepares both packets. Typical active effort 45–90 minutes, with additional review if a provider constraint changes the plan.
- Confirm existing capacity or decide on a demonstrated media/recording constraint, and designate policy and qualified clinical review owners if needed. Typical active effort 45–120 minutes. Do not approve spending by implication.
- Review and sign off on policy decisions, residual risks and the exact release/rollback authority. Typical active effort 90–180 minutes across review sessions. Keep founder work within the daily four-hour limit.

There is no Stripe Support inquiry in the queue. No deployment, financial activation or spending is authorized by this forecast.
