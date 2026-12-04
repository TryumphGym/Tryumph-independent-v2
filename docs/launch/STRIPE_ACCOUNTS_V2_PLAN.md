# Stripe Accounts v2 transition

Assume v2 parity is needed. The current path creates Express accounts and hosted account links through v1 and uses v1 account retrieval to gate earnings payout readiness. That path has verified sandbox onboarding. Preserve it while proving an isolated v2 path.

1. Confirm the exact supported recipient configuration for the platform's separate charges and transfers model. Check the Endive SDK fields for Express dashboard access, liability and fee responsibilities, and requested transfer and payout capabilities. Verify the hosted account-link use case and product eligibility before any provider write.
2. Keep existing account IDs and ledger foreign keys. Stripe documents using v2 account IDs with compatible v1 endpoints. Explicitly prove compatible retrieval plus transfer, transfer reversal and payout operations in sandbox under separate approval. Maintain transfer and bank payout statuses independently.
3. Normalize only explicitly retrieved capability state. Compare v2 recipient balance transfer/payout state with existing v1 readiness. Missing or failed retrieval holds outgoing settlement. Retain onboarding progress and error handling without creating a new account for an existing trainer.
4. Confirm exact v2 thin-event destination and signing requirements. Verify signatures and account/environment context before looking up current state. Exercise duplicates, stale deliveries and retries independently from existing platform/Connect snapshot destinations and replay. Subscribe to reviewed event types only.
5. Add sandbox-only opt-in by explicit approval, then prove new synthetic onboarding and mature existing v1 compatibility, idempotent account reuse, verification, transfer, reversals, failure and payout tracking. Keep production routing on the reviewed path until the founder approves a release. Rollback routes new requests away from v2 and preserves account IDs and ledgers.
6. Resolve unresolved Stripe platform policy in writing. The founder support inquiry remains useful for sequencing. It does not gate local engineering and no live settings change is authorized.

The installed SDK exposes v2 Accounts creation and recipient transfer and payout types. The actual account configuration and provider compatibility are unverified. [Stripe Accounts v2 overview](https://docs.stripe.com/connect/accounts-v2)
