# Account deletion fulfillment

The account form records one authenticated request and retries return its original receipt. Fulfillment currently requires an operator workflow. The QA rollout exercises synthetic request records only.

## Disposition to approve before implementation

| Data class | Proposed action | Decision needed |
| --- | --- | --- |
| Supabase Auth sessions and access tokens | Revoke refresh sessions, block account actions during fulfillment, and check that existing bearer tokens cannot read or write private data during the transition | Approve reauthentication method, identity verification, and the window for cancellation |
| Profile, goals, journal, photos and workout history | Remove owned private files and metadata after verifying ownership and confirming no active safety hold | Approve deletion deadline, backup expiry and the status communicated to the requester |
| Posts, comments, messages and reports | Remove or anonymize eligible authored content with audience permissions preserved. Hold necessary abuse and dispute evidence under restricted operator access | Approve disposition for multi-party records and what evidence is subject to a hold |
| Bookings, memberships, refunds, invoices, earnings and bank payouts | Separate identifiable account access from the retained financial audit trail. Stable internal references must still resolve reconciliation and legally required records | Qualified reviewer must confirm retention by record class and approve how unresolved balances or disputes affect timing |
| Provider-held copies | Map identity, mail, video and payment providers separately. Record only required references and confirmation of actions taken under provider rules | Confirm legal responsibility and appropriate contact or API path per provider |

## Engineering acceptance

1. Expose a founder-only request queue with reauthentication, explicit identity verification outcome and audited state transitions. Use separate operations for review, approval and fulfillment. Require a reproducible dry run before a write. Keep held data out of ordinary admin or member views.
2. Enumerate a synthetic account's exact ownership and object paths before cleanup. Resolve all foreign-key references first. Preserve financial records with stable references through an independently reviewed migration before considering Auth deletion. Return counts and categories in operator logs.
3. Apply reversible access restrictions first. Verify stale sessions, signed links and account switching. Make each cleanup stage idempotent with a durable checkpoint, explicit failure reason and retry behavior. Recheck backups, provider results, open refunds and holds before finishing.
4. Reconcile post-cleanup counts and a sample financial history under eligible operator access. Test partial failures and interrupted retries. Obtain approval for a separate synthetic deletion run before testing any destructive path.

Qualified legal and privacy review must determine applicable response deadlines, scope, exceptions and notice language. [External review packet](EXTERNAL_REVIEW_PACKET.md#account-deletion-disposition)

## Local dependency and stale-session evidence

The isolated schema catalog found 109 direct foreign keys to `auth.users`: 75 NO ACTION, 30 CASCADE, three SET NULL and one RESTRICT. A local hard-delete simulation cascaded the request receipt and left one legacy message visible to an emulated stale authenticated subject. A separate synthetic account with Stripe provider state could not be deleted because the financial reference restricted it. These were isolated database tests and did not exercise actual hosted token revocation.

The approval packet needs a durable minimized case receipt outside the Auth cascade, explicit transfer or closure rules for shared Trybes, legal holds and durable financial references, and revocation checks for existing sessions and signed media links before cleanup. Verify that interrupted fulfillment can be resumed safely before any hosted destructive exercise. No hosted deletion is authorized by this evidence.

### Non-destructive review queue

Migration `0114` backfills an opaque case receipt for existing requests. The member can read only their own receipt. Founder HQ requires both the configured founder identity and administrator role. It displays minimized case details and permits an audited transition to reviewing or a fixed hold category. The queue has no fulfillment action.

Recommended approval decisions are to verify the requester before any access change, preserve a bounded and documented cancellation period, then revoke refresh sessions and block private data access from existing access tokens before deleting anything. Separately confirm how to invalidate previously issued media links. Retain only legally reviewed financial, contractual or safety records for documented periods, with explicit hold reasons, owners and review dates. Keep case receipts independent of deleted Auth accounts and confirm the receipt retention period with the same review. A synthetic destructive rehearsal requires separate authorization.
