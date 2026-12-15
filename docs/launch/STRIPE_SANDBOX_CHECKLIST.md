# Tryumph Stripe sandbox configuration

Use the existing sandbox, synthetic trainers and test cards. Configure the QA deployment only after migration `0081_stripe_reconciliation.sql` and the matching QA Worker build are deployed. Keep public membership checkout and the staging commerce switch off. The Worker rejects mixed Stripe key modes and webhook sources.

1. In Stripe Workbench, create two **Snapshot** destinations using **`2026-11-18.endive`**. The server pins the same API version and the lockfile pins `stripe@23.2.0`. Keep each destination’s signing secret distinct. [Stripe webhook setup](https://docs.stripe.com/webhooks) · [Connect event sources](https://docs.stripe.com/connect/webhooks?accounts-namespace=v1)
2. For **Your account**, use `https://tryumph-qa.mackenzie-anne-ryan.workers.dev/api/public/webhooks/stripe` and store its signing secret as `STRIPE_WEBHOOK_SECRET`.

   - Checkout: `checkout.session.completed`, `checkout.session.async_payment_succeeded`, `checkout.session.async_payment_failed`, `checkout.session.expired`.
   - Private balances: `payment_intent.succeeded`, `payment_intent.payment_failed`, `payment_intent.canceled`.
   - Memberships: `customer.subscription.created`, `customer.subscription.updated`, `customer.subscription.deleted`, `invoice.created`, `invoice.paid`, `invoice.payment_failed`, `invoice.payment_action_required`, `invoice.finalization_failed`.
   - Refunds and disputes: `charge.refunded`, `refund.created`, `refund.updated`, `refund.failed`, `charge.dispute.created`, `charge.dispute.updated`, `charge.dispute.closed`.
   - Transfers: `transfer.created`, `transfer.updated`, `transfer.reversed`.

   Stripe may display the legacy `customer.bank_account.updated`, `customer.card.updated` and `transfer.canceled` events after saving. With the exact server allowlists deployed, signed deliveries for these events are acknowledged without settlement or reconciliation. The scheduled platform replay filters returned events against the same configured event names.

3. For **Connected accounts**, use `https://tryumph-qa.mackenzie-anne-ryan.workers.dev/api/public/webhooks/stripe/connect` and store its signing secret as `STRIPE_CONNECT_WEBHOOK_SECRET`.

   - Verification: `account.updated`, `capability.updated`, `account.external_account.created`, `account.external_account.updated`, `account.external_account.deleted`.
   - Bank payouts: `payout.created`, `payout.updated`, `payout.paid`, `payout.failed`, `payout.canceled`, `payout.reconciliation_completed`.

4. Set `STRIPE_EXPECTED_MODE=test` and install the sandbox `STRIPE_SECRET_KEY` as a QA Worker secret. Set `VITE_STRIPE_PUBLISHABLE_KEY` to the sandbox publishable key when building the QA browser app and `CREATOR_PORTAL_CONFIGURATION_ID` for portal acceptance. Use a synthetic Express trainer and verify the current transfers capability and payout readiness. Keep credentials in the dashboards.
5. Verify that Cloudflare **Workers & Pages → tryumph-qa → Settings → Triggers** lists the existing `*/5 * * * *` trigger. Keep `STRIPE_RECONCILIATION_ENABLED=false` and `STRIPE_AUTO_RECONCILE_TRANSFERS=false` for the current acceptance baseline. Leave `STRIPE_QA_REFUNDS_ENABLED` and `STRIPE_QA_TRANSFERS_ENABLED` unset or false. Manual QA transfer dispatch also requires the exact QA Worker origin and database, an explicit sandbox key and test mode, and automatic transfers set to false. Keep the manual gate closed unless separately approved. Refund dispatch in QA requires separate sandbox approval, an explicit test-mode configuration, and a sandbox key. The attendance-only QA Worker skips routine maintenance. Any sandbox recovery exercise needs its own reviewed execution path, scope and approval. [Runtime bindings](CONFIGURATION.md) · [Provider approval scopes](PROVIDER_ACCEPTANCE_APPROVALS.md)
6. Exercise both destinations using real sandbox objects and signed deliveries. Cover verification changes, paid and failed Checkout, the private balance after verified LiveKit attendance, repeat and delayed events, partial and failed refunds, dispute restoration, transfer reversal, and the bank-payout status view. Use a private QA path for recurring checkout while the public gate is off. Compare Stripe’s object IDs and amounts with the QA database before marking cases accepted.

Reconciliation can reattach app-created transfers and reversals with exact operation metadata. Unmatched transfers and out-of-band reversal amounts pause outgoing operations for the affected destination for review. Compare the provider and app operation IDs, destination, currency, gross and reversed amounts before clearing any alert. A successful transfer is accounted separately from money Stripe reports as paid to a bank. The bank totals cover tracked payouts for that connected account and can include money from other sources.

Event recovery starts with the preceding 29 days and uses a durable paginated cursor with a 15-minute overlap. The scheduled sweep revisits known transfer IDs regardless of age. Recover older unlinked objects from original Stripe IDs and statements. No live Stripe operation or account plan change is needed for sandbox acceptance.

## Existing QA destination and onboarding gate

The existing QA Connect destination delivered an `account.updated` snapshot at `2026-08-26.dahlia` successfully. Keep that destination for QA. The Worker retrieves current provider objects using its pinned Endive client.

Sandbox-only Accounts v1 support allowed a never-attempted QA Trainer Studio fixture to create an Express account and open Stripe’s onboarding page. The linked account initially synchronized as restricted. After synthetic hosted onboarding, QA observed active transfers and payouts enabled, and the trainer row synchronized to payout-ready. Transaction and bank-payout acceptance remain open. Live-mode compatibility remains a separate launch gate. [Production compatibility requirement](MASTER_QA_MISSION.md#production-stripe-compatibility-requirement)
