BEGIN;
-- Read-only source-specific receipt reporting. Do not join receipts to earnings:
-- one purchase can have several earnings/adjustment rows. Never call this revenue.
CREATE OR REPLACE FUNCTION public.founder_marketplace_receipt_summary(p_from timestamptz,p_until timestamptz)
RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path='' AS $$
DECLARE result jsonb;
BEGIN
 IF p_from IS NULL OR p_until IS NULL OR NOT isfinite(p_from) OR NOT isfinite(p_until)
 OR p_from>=p_until OR p_until-p_from>interval '366 days'
 THEN RAISE EXCEPTION 'Select a bounded receipt reporting period' USING ERRCODE='22023'; END IF;
 WITH receipts AS (
  SELECT 'programs'::text AS source,price_cents::bigint AS gross,fee_cents::bigint AS fee,refunded_cents::bigint AS refund
  FROM public.program_orders WHERE paid_at>=p_from AND paid_at<p_until
  UNION ALL
  SELECT 'memberships',price_cents::bigint,fee_cents::bigint,refunded_cents::bigint
  FROM public.creator_receipts WHERE paid_at>=p_from AND paid_at<p_until
  UNION ALL
  SELECT CASE kind WHEN 'tokens' THEN 'checkout' WHEN 'live' THEN 'live_checkout' ELSE 'legacy_booking' END,gross_cents::bigint,fee_cents::bigint,refunded_cents::bigint
  FROM public.checkout_payment_state WHERE created_at>=p_from AND created_at<p_until
  UNION ALL
  SELECT 'private',gross_cents::bigint,fee_cents::bigint,refunded_cents::bigint
  FROM public.private_booking_payments WHERE created_at>=p_from AND created_at<p_until
  UNION ALL
  SELECT 'recognized_ads',gross_cents::bigint,fee_cents::bigint,0::bigint
  FROM public.ad_settlement_events WHERE created_at>=p_from AND created_at<p_until
 ), sources AS (
  SELECT unnest(ARRAY['checkout','private','programs','memberships','live_checkout','legacy_booking','recognized_ads']) AS source
 ), groups AS (
  SELECT s.source,count(r.source) AS receipts,coalesce(sum(r.gross),0) AS gross,
   coalesce(sum(r.refund),0) AS refunds,coalesce(sum(r.fee),0) AS known_fees,
   count(*) FILTER (WHERE r.source IS NOT NULL AND r.fee IS NULL) AS missing_fees
  FROM sources s LEFT JOIN receipts r USING(source) GROUP BY s.source
 )
 SELECT jsonb_build_object('from',p_from,'until',p_until,'rows',
  jsonb_agg(jsonb_build_object('source',source,'receipts',receipts,'gross',gross,
   'refunds',refunds,'knownFees',known_fees,'missingFees',missing_fees) ORDER BY source))
 INTO result FROM groups;
 RETURN result;
END;
$$;
REVOKE ALL ON FUNCTION public.founder_marketplace_receipt_summary(timestamptz,timestamptz) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.founder_marketplace_receipt_summary(timestamptz,timestamptz) TO service_role;
COMMIT;
