-- Use the approved existing Tryumph QA project. The caller compares the ledger
-- fingerprint, booleans and counts against the exact deployment preflight.
BEGIN READ ONLY;
SELECT
  count(*) AS records,
  encode(extensions.digest(
    string_agg(version || ':' || coalesce(name, ''), E'\n' ORDER BY version),
    'sha256'
  ), 'hex') AS ledger_fingerprint,
  (SELECT coalesce(bool_or(enabled), false) FROM public.creator_commerce) AS membership_open,
  (SELECT coalesce(bool_or(enabled), false) FROM public.program_commerce) AS program_checkout_open,
  (SELECT count(*) FROM public.live_sponsor_receipt_reconciliation) AS sponsor_receipts,
  (SELECT count(*) FROM public.checkout_payment_state) AS payments,
  (SELECT count(*) FROM public.trainer_earnings) AS earnings,
  (SELECT count(*) FROM public.live_recordings) AS recordings,
  (SELECT count(*) FROM public.program_pdf_scans) AS scans,
  NOT has_function_privilege('authenticated',
    'public.record_live_sponsor_reconciliation(text,text,uuid,integer,text,integer,integer)',
    'EXECUTE') AS sponsor_browser_denied,
  NOT has_column_privilege('authenticated', 'public.spotlight_campaigns',
    'admin_eligible', 'UPDATE') AS spotlight_direct_approval_denied
FROM supabase_migrations.schema_migrations;
ROLLBACK;
