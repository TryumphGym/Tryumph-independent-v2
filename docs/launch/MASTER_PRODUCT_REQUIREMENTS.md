# TRYUMPH GYM — AUTONOMOUS PRODUCT COMPLETION AND JANUARY 1 LAUNCH SPRINT

Act as Tryumph Gym's lead engineer, technical architect, implementation team and QA lead.

Our objective is a complete, functional January 1, 2027 launch, with substantial engineering completion before Christmas.

The founder has completed an extensive product review and delegated routine product decisions within the established Tryumph vision. Work independently wherever possible, minimize unnecessary founder involvement and continue all authorized work while awaiting decisions on genuine blockers.

This assignment supplements all existing founder-approved requirements. It does not replace or invalidate previously approved functionality.

## 1. ESTABLISH THE CURRENT STATE

Before implementing changes:

- Review the latest repository state, launch completion plan, requirements registry, autonomous sprint report, migrations, existing functionality and test evidence.
- Identify changes since the previous sprint.
- Preserve existing working functionality.
- Audit before building to avoid duplicate implementations.
- Distinguish between implemented, partially implemented, locally tested, hosted QA verified and production-ready functionality.
- Reassess the engineering timeline against the expanded requirements in this assignment.
- Identify independent workstreams that can proceed concurrently.
- Identify the critical path and provider dependencies.

Use the existing QA branch and isolated staging environment. Do not modify production.

Preserve existing provider integrations, startup credits, cost controls and infrastructure safeguards.

Do not stop after producing an audit or implementation plan. Immediately proceed with authorized, unblocked engineering work.

## 2. PRODUCT VISION AND DECISION FRAMEWORK

Tryumph Gym is positioned as "Twitch meets fitness."

Tagline: "You don’t have to win, You just gotta Try(Umph)."

Use the following principles to resolve routine product and engineering decisions:

- Tryumph is a gym in your living room, not another general-purpose social media platform.
- Fitness should be accessible regardless of income, childcare, schedule or fitness ability.
- Busy parents, stay-at-home parents and people without childcare are a primary audience, but the platform should remain welcoming to other adults.
- Showing up matters more than perfection.
- Encouragement is more important than competition.
- Trainers should have the tools to build successful independent businesses.
- Member information is private by default.
- Members decide what progress means to them and what information they share.
- Interfaces should be intuitive, uncluttered, accessible and mobile-friendly.
- Avoid unnecessary operating expenses.
- No mandatory platform subscription.
- Preserve transparent and fair trainer compensation.
- Do not silently remove previously approved launch functionality.

Make reasonable, reversible product and engineering decisions independently.

Escalate consequential financial, legal, safety, privacy, irreversible architectural or launch-scope decisions.

Where requirements conflict, prioritize the most recent explicit founder decision.

Do not treat historical proposals, illustrative examples or assistant-generated recommendations as explicitly approved requirements.

## 3. MEMBER REGISTRATION, ONBOARDING AND ACCESS

Audit and implement:

- Free account registration without requiring payment information.
- Secure email verification.
- Secure password recovery.
- Session management.
- Optional guided onboarding with a prominent Skip for Now option.
- Ability to complete or update onboarding preferences later.
- Private-by-default fitness information.
- Adult-only launch, with youth functionality remaining disabled.

### Guest access

Public on-demand workouts must be accessible without an account by default.

Trainers may choose to require free registration for individual on-demand workouts.

Allow guests to browse:

- Public on-demand workouts.
- Public trainer profiles.
- Public live class listings.
- Public program listings.
- Other appropriately public discovery content.

Require an account for:

- Reserving and attending live classes.
- Accessing programs.
- Purchasing memberships.
- Booking private training.
- Saving workouts.
- Personal fitness tracking.
- Joining and participating in Trybes.
- Messaging.
- Accountability partnerships.
- Coaching relationships.
- Other personalized or transactional functionality.

Subscriber-exclusive content requires appropriate authentication and valid entitlement.

Encourage guest registration through the benefits of personalization, progress tracking and community participation without unnecessarily interrupting public workouts.

## 4. MEMBER PROFILES AND PRIVACY

Member profiles should facilitate fitness-related connections rather than operate as personal social media timelines.

Include appropriate:

- Display name.
- Profile photo.
- Optional biography.
- Friend connections.
- Accountability connections.
- Member-controlled Trybe visibility.
- Member-controlled achievement visibility.

Do not create personal posting timelines.

Ordinary community conversations and posts originate within Trybes.

Keep fitness goals, workout history, weight, measurements, progress photos, health-related information, private notes, email addresses and payment information private by default.

Allow appropriate visibility settings and revocable sharing permissions.

Never expose sensitive information simply because another person is a friend, follower, accountability partner, trainer or fellow Trybe member.

## 5. MEMBER DASHBOARD

Create an encouraging, useful member dashboard containing:

- Rotating encouraging quotes about showing up.
- Personalized workout suggestions.
- Pick For Me functionality with the ability to request another suggestion.
- Available-time workout suggestions for 5, 10, 15, 20 and 30+ minutes.
- Goal reminders.
- Quick progress logging.
- Show-up streaks.
- Upcoming live reservations.
- Planned workouts.
- Authorized shared accountability activities.
- Relevant Trybe updates.
- New workouts, programs and live classes from followed trainers.
- Useful empty states for new members.

Recommendations should consider goals, preferences, available time, equipment and fitness ability without unnecessarily restricting discovery.

Avoid guilt-based messaging or discouraging members who have missed workouts.

## 6. FITNESS GOALS AND PROGRESS TRACKING

Support multiple simultaneous fitness goals.

Include family-centered and everyday goals, not just traditional athletic or weight-loss goals.

Examples include:

- Keeping up with children.
- Increasing everyday energy.
- Becoming stronger for everyday tasks.
- Returning to fitness postpartum.
- Improving core strength.
- Building consistency.
- Making time for oneself.
- Improving mobility and flexibility.
- Increasing endurance.
- Running a 5K or marathon.
- Improving athletic performance.
- Building muscle.
- Losing weight.
- Improving confidence.
- Supporting active aging.

Provide goal-specific tracking rather than treating every goal as weight loss.

Include:

- Progress charts.
- Milestones.
- Optional weight tracking.
- Optional body measurements.
- Strength tracking.
- Endurance tracking.
- Workout history.
- Custom manual activity logging.
- Private progress photos.
- Goal-relevant educational tips.
- Encouraging progress feedback.
- Non-scale victories.
- Appropriate goal-based workout and program suggestions.

Trainers should be able to tag content with relevant fitness goals.

### Goal-specific progress

Support relevant measurements and indicators for different goals.

For example:

- Weight-related goals: optional weight, measurements, strength, consistency and non-scale progress.
- Marathon goals: distance, endurance, pace and milestones.
- Strength goals: resistance, repetitions and progression.
- Everyday fitness goals: energy, endurance and ability to perform everyday activities.
- Core goals: stability, strength and exercise progression.
- Consistency goals: completed activities, show-up days and workout frequency.

Educational tips should explain concepts such as normal weight fluctuations, muscle density, recovery, consistency and non-scale progress without making unsupported health claims.

### Diastasis recti tracking

Include optional private diastasis recti tracking.

Support:

- Measurement date.
- Measurement method.
- Measurements above, at and below the belly button.
- Optional symptoms and discomfort.
- Core strength and stability observations.
- Optional doming or coning observations.
- Breathing and core exercise progress.
- Personal notes.
- Notes from qualified healthcare professionals where voluntarily entered.

Self-reported measurements must be presented as approximate observations, not diagnoses.

Do not imply that gap closure alone establishes recovery.

Health-related educational content must be evidence-based and subject to appropriate qualified review before publication.

Do not provide medical diagnoses or unsupported treatment recommendations.

Nutrition functionality remains disabled for launch.

### Progress photos

Support private progress photos with:

- Optional front, side and back views.
- Date-based organization.
- Progress comparisons.
- Optional notes and measurements.
- Member-controlled deletion.
- Explicit, granular sharing permissions.

Progress photos must never automatically appear in community feeds, trainer profiles, advertisements or testimonials.

Do not use private progress photos for advertising, AI training or promotional purposes without separate explicit consent.

Allow members to optionally share achievements or milestones without revealing their actual weight, measurements, photos or sensitive health information.

## 7. TRAINER-CLIENT COACHING RELATIONSHIPS

Support mutually accepted trainer-client relationships independent of purchases.

A coaching relationship must not obligate trainers to provide unpaid personalized coaching.

Allow members to grant and revoke individual trainer permissions for:

- Fitness goals.
- Workout history.
- Weight.
- Body measurements.
- Progress photos.
- Diastasis recti information.
- Strength and endurance metrics.
- Personal notes.

Trainers must never receive automatic access to private progress information simply because someone:

- Follows them.
- Joins their Trybe.
- Purchases a program.
- Attends a live class.
- Purchases a membership.
- Books a private training appointment.

Provide a client-management area within Creator Studio.

Include appropriate functionality for:

- Viewing explicitly authorized progress information.
- Recommending workouts and programs.
- Suggesting fitness goals.
- Providing progress feedback.
- Supporting personalized coaching relationships.
- Managing active clients.
- Appropriate notifications.

Allow personalized coaching to be an optional membership benefit.

Enforce permissions server-side, log sensitive information access and revoke access promptly when permission is withdrawn or the relationship ends.

## 8. WORKOUT HISTORY, STREAKS AND ACHIEVEMENTS

Automatically log qualifying completed platform workouts, live classes, private sessions and program activities.

Allow members to manually record activities they personally consider exercise.

Manual activities should support:

- Custom activity name.
- Date.
- Duration.
- Optional intensity.
- Optional notes.
- Editing and deletion.

Do not automatically classify ordinary activities as workouts.

Prevent duplicate activity records, including retries and repeated requests.

Distinguish manually reported activity from verified platform activity.

Manual activity records must not improperly trigger financial transactions, paid entitlements or verified program completion.

Provide useful weekly, monthly and lifetime activity summaries.

### Show-up streaks

Count show-up streaks based on daily login, not mandatory exercise.

Include:

- Current streak.
- Longest streak.
- Lifetime show-up days.
- Correct local-day handling.

### Your Tryumphs

Create an encouraging achievement system called Your Tryumphs.

Examples include:

- First Step: first completed workout.
- Showing Up: consistent login milestone.
- Better Together: first shared workout.
- My First Tryumph: first achieved goal.
- Making Time: accumulated workout minutes.
- Fresh Start: returning after a break.

Preserve earned achievements after streak resets.

Allow optional sharing with friends, accountability partners and eligible Trybes.

Avoid competitive leaderboards, body comparisons and unhealthy exercise incentives.

## 9. TRYBES AND COMMUNITY FEED

All ordinary community posts originate within Trybes.

Do not create personal social-media timelines or a separate general-purpose posting system.

The main community feed should aggregate:

- Public posts from public Trybes for discovery.
- Posts from joined Trybes.
- Eligible posts from followed trainers.
- Private posts from public Trybes the member belongs to.
- Posts from private Trybes the member belongs to.
- Subscriber-exclusive posts where the member has the necessary entitlement.

Following a trainer must not bypass Trybe membership or subscriber restrictions.

Clearly identify the originating Trybe on each feed post.

Provide intuitive feed organization, such as For You, My Trybes, Following and Discover, where appropriate.

Enforce visibility rules server-side.

### Trybe types

Support:

- Public Trybes.
- Private Trybes with membership approval.
- Appropriately restricted invitation-only Trybes.

Ordinary members may own a maximum of two Trybes but join unlimited Trybes.

Moderating another person's Trybe does not count toward the ownership limit.

Ownership transfers must respect applicable limits.

Verified trainers may own unlimited Trybes, subject to anti-abuse safeguards.

Preserve automatic official trainer Trybes and subscriber-exclusive Trybes.

Administrators must be able to restrict community creation privileges when abused.

### Community management

Support appropriate:

- Trybe names and descriptions.
- Cover images.
- Community rules.
- Owner and moderator roles.
- Membership approvals.
- Invitations.
- Membership removal.
- Pinned posts.
- Announcements.
- Polls.
- Challenges.
- Reporting.
- Moderation.

Allow in-platform sharing of Trybes through messaging.

Sharing a private Trybe must not bypass membership approval.

Invitation-only communities must retain appropriate discovery and invitation restrictions.

### Community content

Allow:

- Text posts.
- Photo uploads.
- Polls.
- Announcements.
- Achievements.
- Challenges.
- Shared Tryumph workouts.
- Shared programs.
- Shared live classes.
- Other authorized Tryumph content links.

Do not allow original community video uploads.

Video uploads remain focused on approved trainer fitness content.

Trainers should be able to share existing workout videos into Trybes without uploading duplicate video files.

Use encouraging reactions rather than negative reaction systems.

Implement appropriate photo moderation, reporting and abuse safeguards.

### Multi-Trybe publishing

Provide multi-Trybe publishing within Creator Studio.

Trainers should be able to:

- Publish a post to multiple authorized Trybes simultaneously.
- Save drafts.
- Schedule posts.
- Edit individual placements.
- Edit all authorized placements when appropriate.
- Maintain separate comments and reactions within each Trybe.

Suppress duplicate feed appearances when members belong to multiple selected Trybes without weakening audience restrictions.

Warn trainers before publishing potentially exclusive content into public communities.

## 10. FRIENDS AND ACCOUNTABILITY PARTNERS

Distinguish between:

- Mutually accepted friendships.
- One-way trainer follows.
- Mutually accepted accountability partnerships.
- Permission-based trainer-client coaching relationships.

Support appropriate friend discovery through usernames, display names, eligible Trybe connections, mutual connections and shareable profiles.

Do not require access to members' phone contacts or address books.

### Accountability partnerships

Allow multiple accountability partners.

Require mutual acceptance.

Allow either participant to end the partnership without requiring approval from the other.

Support optional:

- Shared fitness goals.
- Workout invitations.
- Shared calendars.
- Check-ins.
- Recurring check-in reminders, disabled until enabled.
- Encouragement and achievement sharing.

### Accountability partner discovery

Provide an optional discovery feature for members seeking accountability partners.

Allow voluntarily provided matching preferences for:

- Gender.
- Age range.
- Fitness goals.
- Lifestyle.
- Availability.
- Fitness ability.
- Fitness interests.

Protect member privacy.

Do not expose exact locations, private health information or sensitive personal details.

Matching preferences must not automatically make underlying private information publicly visible.

Require mutual acceptance before establishing partnerships or sharing private activities.

## 11. PERSONAL AND SHARED FITNESS CALENDARS

Provide a personal fitness calendar containing:

- Reserved live classes.
- Private training appointments.
- Planned on-demand workouts.
- Program activities.
- Manually scheduled fitness activities.
- Authorized accountability partner activities.

Support:

- Workout scheduling.
- Workout invitations.
- Optional recurring plans.
- Optional reminders.
- Rescheduling.
- Cancellation updates.
- Appropriate shared workout coordination.

Allow asynchronous on-demand workout invitations, where participants can complete the same workout independently.

Visually distinguish personal activities, partner activities and shared activities.

Provide convenient access to partner messaging from shared calendars.

Accountability partners must be able to see authorized upcoming live class reservations and independently reserve spots in the same class, subject to availability, pricing and entitlements.

### Sharing controls

Upcoming live reservations may be shared with:

- Accountability partners.
- Friends.
- Eligible Trybe feeds.
- Any permitted combination of these audiences.
- Nobody, if the member chooses to keep the reservation private.

Allow members to change sharing preferences after making reservations.

Allow individual activities to remain private.

Private training appointments remain private unless appropriately authorized for sharing.

Immediately revoke shared calendar access when a partnership ends or consent is withdrawn.

Never expose private bookings, health information or payment details without appropriate authorization.

Calendar planning must not trigger payment, token deduction or workout completion.

## 12. MESSAGING, NOTIFICATIONS AND COMMUNITY SAFETY

Use sensible privacy-conscious defaults.

### Messaging

Support:

- Accepted-friend messaging.
- Trainer inquiries without requiring friendship.
- Sharing eligible workouts, programs, live classes, profiles and Trybes through messages.
- Conversation muting.
- Blocking.
- Reporting.
- Rate limiting.
- Unread message indicators.
- Appropriate participant-only message access.

Sharing content must not bypass access restrictions, membership requirements or payment entitlements.

Audit existing messaging functionality before introducing unnecessary complexity.

### Notifications

Support:

- In-platform notifications.
- Appropriate email notifications.
- Notification preferences.
- Live reservation reminders.
- Cancellation and rescheduling notices.
- Relevant trainer and Trybe updates.
- Accountability invitations.
- Optional progress summaries.
- Optional motivational reminders.
- Quiet hours.

Avoid unnecessary notification volume.

### Community safety

Support appropriate:

- Blocking and muting.
- User reporting.
- Content reporting.
- Trybe moderator tools.
- Participant removal.
- Temporary restrictions.
- Administrative escalation.
- Appeals.
- Audit trails.

Verify that blocked users cannot bypass restrictions through alternative interaction paths.

## 13. DISCOVERY, SEARCH AND FILTERING

Perform a comprehensive visual and functional review across:

- On-demand workouts.
- Live classes.
- Programs.
- Trainer discovery.
- Trybes.

Use a consistent, clean, responsive, mobile-friendly filtering design.

Include:

- Prominent search.
- A limited number of frequently used quick-filter chips.
- Collapsible advanced filters.
- Visible active filters.
- Individual filter removal.
- Clear-all functionality.
- Useful empty states.
- Appropriate sorting.

Avoid oversized filter panels, excessive visible options, horizontal overflow and inconsistent layouts.

Preserve existing search functionality and business rules.

Filters should be relevant to the content being browsed, including:

- Duration.
- Difficulty.
- Equipment.
- No-equipment options.
- Workout type.
- Fitness goals.
- Trainer.
- Body area.
- Low-impact options.
- No-jumping options.
- Standing, seated and floor-based workouts.
- Postpartum suitability.
- Accessibility modifications.
- Free, paid and membership-included access.
- Live availability.
- Appropriate scheduling filters.

Use search and filtering behavior to support privacy-conscious demand intelligence.

### Trainer directory

Preserve public trainer discovery.

Trainer profiles should appropriately display:

- Biography.
- Verified credentials.
- Specialties.
- Experience.
- Available workouts.
- Upcoming live classes.
- Programs.
- Memberships.
- Trybes.
- Storefront and affiliate links.
- Appropriate availability information.

Allow trainer reviews from verified participants.

Include trainer responses, reporting and moderation safeguards.

## 14. ON-DEMAND WORKOUTS AND PLAYBACK

Preserve free public on-demand workouts as a core Tryumph offering.

Trainers may require free account registration for individual workouts.

Preserve appropriate subscriber-exclusive content and scheduled releases.

Support:

- Secure video uploads.
- Encoding and processing states.
- Content approval.
- Protected playback where required.
- Appropriate public guest playback.
- Resume functionality for eligible members.
- Accessible playback controls.
- Captions where available.
- Fullscreen playback.
- Workout descriptions.
- Equipment requirements.
- Exercise modifications.
- Relevant workout recommendations.
- Appropriate completion tracking.

Preserve Spotify playlist links rather than unauthorized copyrighted music embedded in workout recordings.

Do not automatically play another workout without appropriate user intent.

Ensure pending, rejected, private or unauthorized videos cannot be accessed through raw media URLs or alternative playback routes.

## 15. ADVERTISING AND SPONSORSHIPS

Preserve the existing water-break-only advertising model.

Ads must never interrupt an active exercise set.

Trainers designate eligible water-break timestamps.

Videos without eligible water breaks must be labeled ad-free and must not generate workout ad revenue sharing.

Preserve:

- Eligible workout ad revenue attribution.
- Direct sponsorship functionality where previously approved.
- Sponsor approval.
- Clearly identified advertising.
- Verified advertising revenue.
- Duplicate revenue attribution prevention.
- Existing community advertising rules.
- Appropriate advertising frequency safeguards.

Do not fabricate advertising revenue from impressions, unverified events or hypothetical sponsorships.

Eligible workout advertising revenue is split 50/50 between trainer and Tryumph after applicable transaction fees and before hosting costs.

Community advertising revenue remains 100% Tryumph.

### Live-class water-break sponsorships

- Hosting trainers can start and end timed group-class water breaks without disconnecting LiveKit or altering attendance.
- Optional, disclosed live sponsorships appear only during trainer-initiated water breaks and respect trainer opt-out, ad-free access and private coaching exclusions.
- Founder HQ manages approved live sponsorship images and short videos, targeting classes, trainers, categories or platform inventory with schedules, inventory limits and viewer frequency caps.
- Live sponsorship placement uses a provider-independent interface and excludes private fitness, health and camera data from targeting.
- Live sponsorship views are deduplicated across reconnects and reported to the hosting trainer and Founder HQ separately from attendance and admission earnings.
- Live sponsorship revenue reconciliation uses verified proceeds and a founder-approved revenue policy separately from live admission.

Do not use sensitive health information for advertising targeting.

Do not introduce unapproved advertising contracts, categories, spending or financially consequential advertising policies.

## 16. LIVE CLASS DISCOVERY, RESERVATIONS AND ATTENDANCE

Preserve:

- $5 paid live drop-ins.
- Free live classes.
- Membership-included live attendance.
- Trainer-defined schedules.
- Appropriate class capacity controls.
- Reservation and cancellation functionality.
- Correct local-time display.
- Attendance verification.
- Reconnection safeguards.

### CRITICAL TOKEN PAYMENT RULE

Reservations must never deduct tokens.

Tokens are deducted only upon verified successful admission to a paid live class.

Required behavior:

- Browsing a class: no deduction.
- Reserving a spot: no deduction.
- Adding a class to a calendar: no deduction.
- Canceling a reservation: no deduction.
- Not attending: no deduction.
- Failed connection: no deduction.
- Successful paid admission: one token.
- Disconnecting and rejoining the same class: no additional deduction.
- Attending a free class: no deduction.
- Attending an eligible membership-included class: no token deduction.

If a trainer cancels a class after applicable tokens have been deducted, return the applicable tokens.

Members without sufficient tokens or eligible entitlements must resolve payment before entering a paid class.

Implement atomic, idempotent admission and payment handling.

Do not treat merely requesting a room token, making a reservation or initiating a connection as sufficient evidence of attendance.

Use verified admission and appropriate reconciliation to prevent charges for unsuccessful connections.

Preserve failure recovery and prevent concurrent admission or reconnect exploits.

### Membership attendance safeguards

Preserve:

- Maximum 31 included live attendances per member, per trainer, per America/Chicago calendar month.
- Lower allowances for limited-access tiers.
- Combined scheduled and subscriber live attendance allowances.
- Correct reconnect handling.
- Expiration of unused admission holds.
- Concurrent admission protection.
- No duplicate attendance consumption.

## 17. LIVE CLASSROOM AND RECORDINGS

Live classroom defaults:

- Member cameras optional.
- Member microphones muted initially.
- Trainer-controlled participant interactions.
- Live text chat.
- Appropriate participant management.
- Safety and moderation controls.

Provide appropriate trainer hosting functionality and preserve existing classroom capabilities.

### Recording privacy

Record only the trainer by default.

Require explicit consent before recording member audio or video.

Provide clear recording notices and appropriate privacy controls.

Preserve:

- Live recording workflows.
- Recording import.
- Trainer review.
- Content approval.
- Protected playback.
- Recording recovery.
- Appropriate retention controls.
- Failed-import handling.

Prevent late or duplicate provider events from incorrectly reverting recording state.

Preserve existing QA recording infrastructure and provider safeguards.

## 18. PRIVATE 1-ON-1 TRAINING

Preserve trainer-defined pricing and private booking functionality.

Preserve the existing payment model:

- 25% booking deposit.
- Remaining 75% charged only after both eligible participants attend.
- Appropriate attendance verification.
- No duplicate charges.
- Failed-payment recovery.
- Replacement-card and authentication recovery.
- Existing rescheduling safeguards.
- Cancellation and no-show policies.
- Access restrictions where payment settlement is required.

Preserve the 90% trainer and 10% Tryumph revenue split after applicable transaction fees and before hosting costs.

Support appropriate trainer availability, appointment management and member communication.

Do not introduce new financially consequential discounts, packages or cancellation policies without appropriate approval.

## 19. PROGRAMS MARKETPLACE

Preserve and fully verify all nine program combinations:

1. Free PDF-only.
2. Paid PDF-only.
3. Membership-exclusive PDF-only.
4. Free video-only.
5. Paid video-only.
6. Membership-exclusive video-only.
7. Free hybrid.
8. Paid hybrid.
9. Membership-exclusive hybrid.

Programs may include structured fitness plans, printable guides, workout series and challenges.

Support:

- Program discovery.
- Descriptions and previews.
- Structured program organization.
- Trainer-defined pricing.
- Appropriate program schedules.
- Enrollment.
- Progress tracking.
- PDF-based activity completion.
- Video-based activity completion.
- Trainer editing.
- Content and asset approval.
- Protected media access.
- Appropriate membership entitlements.
- Refund and expiration handling.
- Immutable purchased editions.

### PDF security and delivery

Provide authenticated in-platform PDF viewing and authorized downloading.

Support printable worksheets and workout logs where appropriate.

Preserve:

- Private storage.
- File type and size restrictions.
- Independent malware scanning.
- Exact-file review and scan attestations.
- Appropriate content review.
- Signed access.
- Signed URL expiration.
- Wrong-edition denial.
- Pending and rejected asset denial.
- Refunded and expired entitlement denial.
- Raw storage and CDN access denial.

Do not weaken independent scanning or approval requirements.

Preserve the 90% trainer and 10% Tryumph program revenue split after applicable transaction fees and before hosting costs.

### Dedicated program directory expansion

- Provide a dedicated searchable Programs discovery directory separate from the personal enrolled-program library.
- Filter program discovery by PDF-only, video-only and mixed media, free, paid and members-only access, and known price range.
- Filter program discovery by difficulty, fitness goals, equipment, program duration and daily time commitment.
- Sort programs by relevance, newest, known price and popularity where sufficient data exists.
- Offer opt-in program recommendations based only on explicitly chosen browsing preferences and a non-personalized browsing option.
- Show program cards with trainer, cover image, media format, duration, difficulty, price and access requirements.
- Reuse Trainer Studio program editing and independent review to manage discovery metadata including PDF-only daily time estimates.
- Cross-link eligible program discovery with trainer profiles, workouts, coaching, live classes and Trybes through existing routes.
- Limit program discovery to currently eligible verified trainers and approved published editions with approved media and current PDF scan readiness.
- Keep private fitness goals and sensitive health information out of program recommendations and analytics while preserving gated paid access, PDF security and established program compensation.

## 20. TRAINER MEMBERSHIPS

Preserve the existing three-tier membership architecture.

Support:

- Up to three trainer-defined tiers.
- Configurable membership names and benefits.
- Subscriber Trybes.
- Included live access where applicable.
- Included programs.
- Exclusive content.
- Optional personalized coaching benefits.
- Pricing safeguards.
- Existing subscriber contract protection.
- Recurring billing.
- Cancellation and entitlement handling.
- Billing Portal.
- Failed-payment recovery.
- Monthly attendance limits.
- Refund reconciliation.
- Dispute reconciliation.
- Transfer and payout reconciliation.

Preserve existing subscribers' contractual pricing and benefits when trainers modify membership offerings.

Preserve existing pricing safeguards and prevent financially unsustainable unlimited-live offerings.

Membership compensation:

- Without live access: 90% trainer, 10% Tryumph.
- With live access: 80% trainer, 20% Tryumph.

Applicable splits occur after transaction fees and before hosting expenses.

Do not introduce financially consequential trials, discounts, annual billing, pricing changes or new benefits without appropriate approval.

## 21. TRAINER ONBOARDING AND VERIFICATION

Preserve and complete:

- Trainer onboarding.
- Credential submission.
- Certification verification.
- CPR/AED verification.
- Manual administrative approval.
- Verified trainer badges.
- Credential expiration tracking.
- Renewal reminders.
- Appropriate restrictions when credentials expire.
- Trainer payout onboarding.
- Independent payout readiness verification.
- Orientation and educational guidance.

Remove the five-video prerequisite for verified trainer live hosting wherever it remains.

Do not require verified trainers to upload five on-demand videos before hosting live classes.

Preserve all other applicable safety, credential, account and payout eligibility requirements.

Professional liability insurance is an approved product direction.

Assess practical requirements, affordability and implementation implications. Obtain founder approval of the final insurance policy before enforcing it.

Do not invent credential requirements or legal obligations.

## 22. CREATOR STUDIO

Provide a cohesive Creator Studio experience comparable in usability to established creator platforms while remaining focused on fitness businesses.

Preserve and complete:

- Studio overview.
- Content management.
- Live class management.
- Programs.
- Memberships.
- Trybes.
- Client management.
- Calendar.
- Analytics.
- Earnings.
- Payouts.
- Storefront.
- Spotlight.
- Trainer Academy.

Include appropriate:

- Content drafts.
- Custom thumbnails.
- Content scheduling.
- Subscriber-exclusive releases.
- Content editing.
- Approval feedback.
- Program building.
- Membership creation guidance.
- Unified scheduling.
- Business performance insights.
- Content opportunity suggestions.
- Trainer achievements.
- Appropriate empty states.

Replacing approved media must trigger appropriate renewed approval.

Reuse existing workout videos in programs where authorized.

Avoid unnecessary duplicate uploads and hosting expenses.

### Trainer Academy

Trainer Academy and standard trainer analytics must be free for verified trainers.

Provide appropriate educational resources covering:

- Content creation.
- Audience growth.
- Marketing.
- Pricing.
- Business management.
- Platform rules.
- Compensation.
- Effective use of Creator Studio.

Preserve existing educational functionality and resources.

## 23. TRAINER STOREFRONTS AND AFFILIATE LINKS

Preserve independent trainer storefronts and affiliate links.

Support appropriate:

- Product images.
- Product descriptions.
- External purchase links.
- Affiliate disclosures.
- Recommended workout equipment.
- Outbound click analytics.
- Product moderation and safety safeguards.

Independent trainer storefront revenue remains 100% trainer.

Trainer affiliate income remains 100% trainer.

Tryumph must not automatically collect a commission from independent external purchases.

Centralized Tryumph merchandise remains deferred.

Preserve previously established merchandise compensation rules for future implementation without exposing unfinished functionality.

## 24. SPOTLIGHT PROMOTIONS

Preserve Spotlight as part of the approved launch scope.

Support appropriate promotion of eligible trainer content, profiles, programs or live classes.

Promoted placements must be clearly identified.

Include appropriate:

- Campaign management.
- Eligibility controls.
- Promotion reporting.
- Impression and click tracking.
- Conversion reporting where measurable.
- Placement frequency safeguards.
- Privacy-conscious audience categories.

Spotlight revenue remains 100% Tryumph.

Do not target sensitive personal or health information.

Do not enable paid Spotlight transactions until applicable terms, pricing, financial safeguards and required approvals are satisfied.

Do not invent or independently approve consequential advertising pricing models.

## 25. ANALYTICS AND DEMAND INTELLIGENCE

Treat analytics as a dedicated product and engineering workstream.

Audit existing event collection, demand intelligence, creator metrics and founder analytics before adding new infrastructure.

Analytics should help trainers understand what members want, identify content gaps and build successful businesses.

### Search and demand intelligence

Collect useful first-party analytics, including:

- Search categories and terms.
- Searches producing no results.
- Selected filters.
- Preferred workout durations.
- Equipment preferences.
- Workout type preferences.
- Search-to-workout conversion.
- Content supply gaps.
- Repeated unmet searches.
- Popular fitness interests and goals where appropriately aggregated.
- Live attendance patterns.
- Program discovery.

Provide trainers with aggregated platform-wide demand insights and eligible My Audience insights.

Identify opportunities where demand exceeds available content.

For example, if members frequently search for short, standing, no-equipment workouts and few matching workouts exist, provide an appropriate content opportunity suggestion.

### Trainer analytics

Include relevant metrics for:

- Content impressions.
- Workout views.
- Unique viewers.
- Watch time.
- Audience retention.
- Workout completion.
- Trainer follows.
- Profile visits.
- Discovery conversion.
- Live reservations.
- Live attendance.
- Cancellations.
- Repeat attendees.
- Private training bookings.
- Repeat clients.
- Program sales.
- Program enrollment.
- Program completion.
- Membership growth.
- Renewals.
- Cancellations.
- Churn.
- Trybe membership growth.
- Community engagement.
- Poll participation.
- Earnings.
- Refunds.
- Transfers.
- Payouts.
- Spotlight performance.
- External storefront clicks.

Support appropriate time-period comparisons and understandable reports.

Standard trainer analytics must be free for verified trainers.

### Analytics privacy

Use:

- Privacy thresholds.
- Sensitive-term filtering.
- Appropriate categorization.
- Deduplication.
- Appropriate retention controls.
- Aggregated reporting.
- Access restrictions.

Never expose individual search histories to trainers.

Exclude private health information, progress photos, personal notes and private messages from general analytics.

Suppress small audience groups where reporting could identify individuals.

Do not sell personal member data.

Do not use sensitive fitness or health information for advertising targeting.

Ensure analytics collection is appropriately disclosed.

Never display fabricated analytics. Use honest empty states when real data is unavailable.

## 26. FOUNDER HQ AND BUSINESS INTELLIGENCE

Preserve and complete Founder HQ.

Provide actionable business intelligence covering:

- Registered members.
- Member acquisition sources.
- Member activation.
- Daily active members.
- Weekly active members.
- Monthly active members.
- Cohort retention.
- Trainer recruitment.
- Trainer onboarding.
- Trainer activation.
- Active verified trainers.
- Trainer retention.
- Marketplace supply and demand.
- Search and content gaps.
- Conversion funnels.
- Customer acquisition costs where measurable.
- Customer lifetime value where sufficient data exists.
- Gross marketplace transaction volume.
- Actual platform revenue.
- Trainer obligations.
- Transaction fees.
- Refunds.
- Disputes.
- Hosting costs.
- Operating expenses.
- Revenue by product category.
- Profitability by revenue stream.
- Profit and cash flow as separate measures.
- Provider usage.
- Startup-credit tracking where supported.
- Operational alerts.
- Pending approvals.
- Unresolved reports.
- Support requests.
- Launch readiness.
- Outstanding technical issues.

Distinguish actual financial data from estimates and forecasts.

Do not misrepresent gross marketplace transaction volume as Tryumph revenue.

Do not fabricate financial or operating metrics.

Use manual entry or clearly identified unavailable states where provider integrations cannot supply information.

Preserve founder-only access and administrative authorization.

## 27. FINANCIAL RULES AND COMPENSATION

Preserve the following compensation model:

- Eligible workout advertising: 50% trainer, 50% Tryumph.
- Paid live drop-ins: 50% trainer, 50% Tryumph.
- Private training: 90% trainer, 10% Tryumph.
- Paid programs: 90% trainer, 10% Tryumph.
- Memberships without live access: 90% trainer, 10% Tryumph.
- Memberships with live access: 80% trainer, 20% Tryumph.
- Community advertising: 100% Tryumph.
- Independent trainer storefronts: 100% trainer.
- Trainer affiliate earnings: 100% trainer.
- Spotlight revenue: 100% Tryumph.

Applicable revenue splits occur after transaction fees and before hosting expenses.

Preserve existing agreements, contractual pricing and transaction-specific compensation rules.

Maintain accurate:

- Financial ledgers.
- Attendance-based charges.
- Payment receipts.
- Refunds.
- Disputes.
- Transfers.
- Transfer reversals.
- Payout reconciliation.
- Failed-payment recovery.
- Duplicate-event protection.
- Missed-webhook recovery.

Clearly distinguish:

- Pending trainer earnings.
- Available trainer earnings.
- Funds transferred to Stripe.
- Confirmed bank payouts.

Do not represent a Stripe transfer as a confirmed bank payout.

Preserve existing transaction safeguards and reconciliation logic.

Do not independently change compensation, refund policies, token pricing, token expiration, financial obligations or payout policies.

Prepare recommendations for unresolved consequential financial policies for founder approval.

## 28. STRIPE CONNECT ACCOUNTS V2

Proceed under the planning assumption that Stripe Accounts v2 compatibility will be required rather than waiting for Stripe Support.

Assess:

- Official provider requirements.
- Existing Accounts v1 implementation.
- Accounts v2 migration requirements.
- Existing connected account compatibility.
- Trainer onboarding.
- Account verification.
- Capability requirements.
- Transfers.
- Transfer reversals.
- Payouts.
- Webhook implications.
- Account lifecycle handling.
- Existing financial ledger compatibility.
- Migration and rollback risks.

Determine the safest implementation approach.

Prepare an implementation plan and proceed with safe isolated engineering and testing.

Do not assume an unverified migration is safe or necessary.

Do not modify production Stripe accounts, live settings or financial gates without explicit approval.

Preserve existing verified sandbox behavior and avoid regressing working payment functionality.

## 29. PROVIDER INTEGRATIONS AND INFRASTRUCTURE

Preserve and complete existing integrations and infrastructure, including:

- Supabase.
- Supabase RLS.
- Cloudflare Workers.
- Existing TanStack Start and Vite architecture.
- Stripe and Stripe Connect.
- LiveKit.
- Bunny.net.
- Existing private file storage.
- Existing recording infrastructure.
- Existing email provider and SMTP configuration.
- Existing advertising integrations.
- Existing scheduled recovery jobs.
- Existing staging and QA infrastructure.

Audit the current state of all outstanding provider integration work.

Preserve startup credits and cost safeguards.

Monitor provider usage and approaching limits where possible.

Do not incur new expenses or enable automatic paid upgrades.

Preserve and verify:

- Signed webhook delivery.
- Duplicate-event handling.
- Protected video playback.
- Unauthorized raw CDN access denial.
- Secure PDF delivery.
- LiveKit two-participant attendance.
- Recording import and recovery.
- Email confirmation and password recovery.
- Contact and support email delivery.
- Payment and entitlement reconciliation.
- Backup and restore.
- Deployment rollback.

Use existing isolated provider resources and synthetic accounts where authorized.

Do not expose secrets or private provider credentials.

## 30. SECURITY, PRIVACY, MODERATION AND SUPPORT

Complete and verify:

- Server-side authorization.
- Supabase RLS.
- Private media and file access.
- Sensitive information sharing and revocation.
- Admin access restrictions.
- Secure account and session management.
- Appropriate stronger authentication for privileged accounts.
- Moderation and reporting.
- Community safety.
- Support workflows.
- Account deletion.
- Personal data access.
- Audit trails.
- Rate limiting.
- Provider webhook verification.
- Backup and restore.
- Deployment rollback.
- Operational monitoring.

Support appropriate customer support categories for:

- Billing.
- Technical problems.
- Trainer concerns.
- Safety.
- Account access.
- Content concerns.

Provide appropriate administrative prioritization of urgent safety and payment issues.

Preserve content approval requirements.

Trainer workout content, paid programs and protected program assets must receive appropriate review before publication.

Community text and photos must have appropriate moderation and reporting safeguards.

Do not weaken existing safeguards to make tests pass.

Prepare necessary privacy, legal, health, advertising and consumer protection policies for founder review.

Do not independently approve legal obligations or claim legal compliance without appropriate verification.

## 31. ACCESSIBILITY, DESIGN AND PLATFORM EXPERIENCE

Preserve Tryumph's branding and encouraging product philosophy.

Provide:

- Mobile-first responsive design.
- Consistent navigation.
- Accessible interface controls.
- Appropriate keyboard navigation.
- Readable text and contrast.
- Useful loading states.
- Useful empty states.
- Clear error messages.
- Appropriate accessible workout information.
- Installable progressive web app functionality.
- Consistent desktop and mobile behavior.

Avoid:

- Oversized filter panels.
- Excessive visible controls.
- Horizontal overflow.
- Inconsistent navigation.
- Unnecessary animations.
- Cluttered interfaces.
- Placeholder buttons.
- Unfinished user-facing screens.

Use reasonable, reversible design decisions independently within the established Tryumph design direction.

## 32. HISTORICAL REQUIREMENTS PRESERVATION AND COMPLETENESS AUDIT

The preceding specification supplements the existing Tryumph product requirements. It does not replace them.

Perform a comprehensive reconciliation against all available:

- Historical product specifications.
- Repository documentation.
- Requirements registries.
- Founder decision records.
- Database migrations.
- Existing routes.
- Existing components.
- Existing tests.
- Business rules.
- Launch plans.
- Provider integration documentation.
- Prior sprint reports.

Preserve previously approved functionality even when it is not explicitly repeated in this assignment.

Where requirements conflict, prioritize the most recent explicit founder decision.

Do not treat historical proposals, illustrative examples or assistant-generated recommendations as approved requirements.

Identify existing features and business rules omitted from this assignment and incorporate them into the master specification rather than removing or overlooking them.

Create a durable master product requirements specification in the repository.

For every requirement, document:

- Requirement ID.
- Product area.
- Source of requirement.
- Founder-approved, delegated default, proposed or deferred status.
- Implementation status.
- Relevant dependencies.
- Acceptance criteria.
- Test coverage.
- Hosted verification evidence.
- Outstanding blockers.

Maintain a durable founder decision log so future engineering sessions do not repeatedly ask questions that have already been answered.

Maintain a consolidated:

- Master product requirements specification.
- Founder decision log.
- Business and compensation rules.
- Feature completion tracker.
- Testing and acceptance evidence.
- Future feature bank.
- Launch readiness checklist.

Continue authorized engineering work while completing this reconciliation.

Do not stop all implementation simply because documentation is incomplete.

## 33. DEFERRED FUNCTIONALITY AND FUTURE FEATURE BANK

Maintain disabled or deferred functionality without exposing unfinished features to launch users.

Preserve the following as future product opportunities rather than January 1 launch dependencies:

- Live Trybe community rooms with real-time community chat.
- Native iOS and Android applications.
- Wearable fitness integrations.
- Nutrition functionality.
- Youth fitness.
- Homeschool fitness.
- Centralized Tryumph merchandise.
- Corporate wellness partnerships.
- In-person fitness events.
- International expansion.
- Multilingual expansion.
- Other previously deferred features.

Do not delete existing useful infrastructure for these features without approval.

Do not use this future feature bank as justification to defer previously approved January 1 functionality.

Spotlight and independent trainer storefronts remain part of the approved launch scope.

## 34. FULL COMMUNITY ACCEPTANCE TESTING

Verify the complete integrated member journey through:

- Registration.
- Optional onboarding.
- Member dashboard.
- Fitness goals.
- Workout discovery.
- Workout completion.
- Workout history.
- Streaks.
- Achievements.
- Trybe discovery.
- Trybe membership.
- Community feed.
- Posts and comments.
- Friendships.
- Accountability partnerships.
- Shared calendars.
- Workout invitations.
- Messaging.
- Notifications.
- Coaching permissions.
- Blocking.
- Reporting.
- Moderation.

Audit what already exists before building duplicate functionality.

Identify missing features, implement necessary changes and add explicit:

- Privacy regression tests.
- Functional regression tests.
- Browser regression tests.
- Mobile regression tests.
- Cross-account authorization tests.
- Permission revocation tests.
- Error recovery tests.

Verify that integrated journeys work with real backend persistence rather than only mocked components.

## 35. FULL JANUARY 1 LAUNCH SCOPE

Preserve the complete approved launch scope, including:

- Public free on-demand workouts.
- Free and paid live classes.
- Private 1-on-1 training.
- Programs marketplace.
- PDF-only, video-only and hybrid programs.
- Trainer memberships.
- Water-break advertising.
- Trybes and community feeds.
- Friendships.
- Accountability partnerships.
- Shared fitness calendars.
- Personal goal tracking.
- Private progress photos.
- Trainer-client management.
- Creator Studio.
- Trainer analytics.
- Trainer Academy.
- Trainer storefronts and affiliate links.
- Spotlight promotions.
- Founder HQ.
- Payments.
- Refunds.
- Payouts.
- Customer support.
- Moderation.
- Security and privacy.

Do not silently reduce the launch to a free-core MVP.

Identify additional work resulting from the expanded requirements and update engineering estimates accordingly.

If the complete scope cannot realistically be achieved within the remaining timeline, provide evidence, explain the critical path and present consequential tradeoffs to the founder.

Do not independently remove launch commitments.

## 36. EXECUTION STRATEGY

Work autonomously across independent workstreams where possible.

Prioritize:

1. Critical launch blockers and existing incomplete integrations.
2. Financial correctness and security.
3. Missing core member and trainer functionality.
4. Provider-dependent acceptance testing.
5. Hosted end-to-end verification.
6. UX improvements and regression coverage.
7. Release preparation and operational readiness.

Audit before building.

Reuse existing components and infrastructure.

Use parallel engineering work where supported while preventing conflicting migrations and overlapping changes.

Continue independent workstreams while waiting for provider access or founder decisions.

Preserve existing launch milestones:

- December 7: provider resources, approvals and critical dependencies.
- December 11: controlled email, protected PDF and signed two-participant room acceptance targets.
- December 18: all nine program combinations and paid product success and adverse-path acceptance targets.
- December 24: financial reconciliation, recording, recovery and release freeze targets.
- December 29: formal go/no-go review.
- January 1: full launch, subject to acceptance gates and explicit approval.

These milestones are planning targets, not evidence of completion.

Reassess feasibility based on current implementation, provider dependencies and the expanded product scope.

Aim for substantial completion before Christmas while maintaining appropriate quality and safety.

## 37. AUTHORIZATION BOUNDARIES

You are authorized to perform:

- Independent engineering.
- Repository audits.
- Local implementation.
- Local testing.
- Isolated nonfinancial QA work.
- Previously authorized benign PDF testing.
- Documentation.
- Regression testing.
- Safe preparation.
- Independent workstream planning.
- Appropriate QA branch commits.

Remain within all previously established approval boundaries.

You are not authorized to:

- Purchase services.
- Incur new expenses.
- Modify production.
- Deploy an unapproved candidate.
- Enable real payments.
- Execute unapproved financial testing gates.
- Change live provider configurations.
- Modify production Stripe accounts.
- Send external communications.
- Publish public content.
- Remove launch commitments.
- Expose secrets or private information.
- Approve consequential legal policies.
- Make irreversible financial or architectural decisions without approval.

Do not interpret this assignment as approval of any previously proposed but unapproved financial testing allowance.

Continue all unblocked work while waiting for founder decisions.

Batch founder questions rather than interrupting repeatedly.

Only escalate decisions that materially affect:

- Finances.
- Legal obligations.
- Safety.
- Privacy.
- Irreversible architecture.
- Launch scope.
- Launch timeline.
- Required provider access.
- Production deployment.

## 38. DEFINITION OF DONE

A feature is not complete merely because code exists or a mocked test passes.

Require appropriate evidence of:

- Real backend persistence.
- Correct server-side permissions.
- Correct desktop functionality.
- Correct mobile functionality.
- Appropriate loading states.
- Appropriate empty states.
- Appropriate failure states.
- Duplicate-action protection.
- Provider integration behavior.
- Automated regression coverage.
- Hosted QA user journeys.
- Financial reconciliation where applicable.
- Appropriate security and privacy controls.
- No unfinished placeholders.
- No fabricated data.
- No unauthorized access.
- No duplicate financial transactions.

Keep the following statuses clearly distinguished:

- Not implemented.
- Partially implemented.
- Implemented but unverified.
- Locally verified.
- Hosted QA verified.
- Production-ready.
- Blocked.

Do not claim production readiness without supporting evidence.

Do not weaken acceptance criteria to improve completion statistics.

Maintain a NO-GO launch status until all required acceptance gates are satisfied and the founder explicitly approves production release.

## 39. REPORTING AND FOUNDER HANDOFF

Maintain a consolidated sprint report containing:

- Current candidate commit.
- Current deployed QA version.
- Current migration state.
- Features completed.
- Existing functionality verified.
- Missing requirements discovered.
- New requirements incorporated.
- Decisions made under delegated authority.
- Decisions requiring founder approval.
- Automated test results.
- Local browser test results.
- Hosted QA evidence.
- Provider integration evidence.
- Financial reconciliation evidence.
- Remaining blockers.
- Required founder actions.
- Estimated founder active time.
- Updated engineering timeline.
- Updated critical path.
- Recommended next autonomous work.
- Launch readiness status.

For each required founder action, provide:

- What needs to be done.
- Why it is necessary.
- Exact provider or interface involved.
- Estimated active time.
- Whether engineering can continue without it.
- Any associated costs or risks.

Minimize unnecessary founder involvement.

Provide concise, actionable instructions rather than requiring the founder to interpret technical implementation details.

## 40. CODEX RESOURCE EFFICIENCY

The founder has limited Codex allowances and wants maximum engineering progress without unnecessary repeated work.

Use resources efficiently.

- Avoid redundant repository scans.
- Avoid repeatedly rereading unchanged files.
- Avoid duplicating existing implementations.
- Avoid unnecessary repeated reports.
- Use targeted tests during development and broader regression testing at appropriate checkpoints.
- Maintain durable progress documentation.
- Preserve useful intermediate work.
- Make subsequent sessions easy to resume.
- Batch related changes and founder questions.
- Do not sacrifice security, financial correctness or meaningful acceptance testing merely to reduce token consumption.

If an execution limit is approaching, preserve current progress and document the exact next steps before stopping.

## FINAL INSTRUCTION

Begin immediately by auditing the current implementation against this complete specification and the existing historical requirements.

Update the master requirements registry, founder decision log, launch completion plan, engineering estimates and critical path.

Then proceed with all authorized, unblocked implementation and testing.

Do not stop after producing a plan.

Do not wait for founder approval of routine, reversible decisions that fall within the established product vision.

Do not rebuild functioning features unnecessarily.

Do not silently defer approved functionality.

Work independently, preserve all financial and safety boundaries, and provide a consolidated evidence-based report when meaningful progress has been completed or genuine founder-dependent blockers remain.

Our objective is a complete, secure, functional Tryumph Gym platform ready for its January 1, 2027 launch.