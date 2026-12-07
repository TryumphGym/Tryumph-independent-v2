BEGIN;
-- Current retained receipt evidence, not historical accounting statements.
-- The boundaries are half-open; deduplicate membership coverage by member.
CREATE FUNCTION public.creator_membership_growth(p_owner uuid,p_start timestamptz,p_end timestamptz)
RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path='' AS $$
DECLARE actor uuid:=auth.uid(); cutoff timestamptz:=least(p_end,now());
BEGIN
 IF actor IS NULL OR actor IS DISTINCT FROM p_owner OR NOT public.account_can_act(actor,false)
 OR NOT EXISTS(SELECT 1 FROM public.profiles p WHERE p.id=actor AND p.role='trainer')
 OR p_start IS NULL OR p_end IS NULL OR NOT isfinite(p_start) OR NOT isfinite(p_end)
 OR p_start>=p_end OR p_end-p_start>interval '366 days'
 THEN RAISE EXCEPTION 'Trainer and valid reporting dates required' USING ERRCODE='42501'; END IF;
 RETURN (
 WITH receipts AS (
  SELECT r.user_id,r.period_start,r.period_end,r.paid_at
  FROM public.creator_receipts r
  WHERE r.trainer_id=actor AND r.user_id<>actor AND r.fulfillable
   AND NOT r.refund_pending AND r.refunded_cents=0 AND r.price_cents>0 AND r.paid_at<cutoff
   AND NOT EXISTS(SELECT 1 FROM public.creator_disputes d WHERE d.order_id=r.id AND d.status IN ('open','lost'))
 ), members AS (
  SELECT user_id,min(paid_at) AS first_retained_payment,
   bool_or(paid_at<=p_start AND period_start<=p_start AND period_end>p_start) AS start_covered,
   bool_or(period_start<cutoff AND period_end>=cutoff) AS end_covered
  FROM receipts GROUP BY user_id
 ), counts AS (
  SELECT count(*) FILTER(WHERE start_covered) AS start_count,
   count(*) FILTER(WHERE end_covered) AS end_count,
   count(*) FILTER(WHERE first_retained_payment>=p_start) AS first_count,
   count(*) FILTER(WHERE end_covered AND NOT start_covered) AS gained,
   count(*) FILTER(WHERE start_covered AND NOT end_covered) AS lost
  FROM members
 )
 SELECT jsonb_build_object(
  'startingMembers',CASE WHEN p_start<cutoff AND start_count>=10 THEN start_count/10*10 END,
  'endingMembers',CASE WHEN p_start<cutoff AND end_count>=10 THEN end_count/10*10 END,
  'firstRetainedPayers',CASE WHEN p_start<cutoff AND first_count>=10 THEN first_count/10*10 END,
  'coverageGained',CASE WHEN p_start<cutoff AND gained>=10 THEN gained/10*10 END,
  'coverageLost',CASE WHEN p_start<cutoff AND lost>=10 THEN lost/10*10 END
 ) FROM counts
 );
END;
$$;
REVOKE ALL ON FUNCTION public.creator_membership_growth(uuid,timestamptz,timestamptz) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.creator_membership_growth(uuid,timestamptz,timestamptz) TO authenticated;
COMMIT;
