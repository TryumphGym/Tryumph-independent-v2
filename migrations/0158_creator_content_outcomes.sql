BEGIN;
-- Aggregate existing measurement and commerce records, without exposing identities,
-- triggering settlement or treating a viewing checkpoint as proof of exercise.
CREATE FUNCTION public.creator_content_outcomes(p_owner uuid,p_start timestamptz,p_end timestamptz)
RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path='' AS $outcomes$
DECLARE actor uuid:=auth.uid();
BEGIN
 IF actor IS NULL OR actor IS DISTINCT FROM p_owner OR NOT public.account_can_act(actor,false)
 OR NOT EXISTS(SELECT 1 FROM public.profiles p WHERE p.id=actor AND p.role='trainer')
 OR p_start IS NULL OR p_end IS NULL OR NOT isfinite(p_start) OR NOT isfinite(p_end)
 OR p_start>=p_end OR p_end-p_start>interval '366 days'
 THEN RAISE EXCEPTION 'Trainer and valid reporting dates required' USING ERRCODE='42501'; END IF;
 RETURN (
 WITH viewing AS (
 SELECT p.user_id,least(p.reported_seconds,v.minutes*60) AS seconds,v.minutes*60 AS duration
 FROM public.creator_playbacks p JOIN public.trainer_videos v ON v.id=p.video_id AND v.user_id=p.trainer_id
 WHERE p.trainer_id=actor AND p.user_id<>actor AND p.created_at>=p_start AND p.created_at<p_end
 AND p.reported_seconds>0 AND v.minutes>0
 ), view_counts AS (
 SELECT count(DISTINCT user_id) AS viewers,count(*) AS sessions,sum(seconds) AS seconds,
 count(*) FILTER(WHERE seconds>=duration*0.9) AS near_end FROM viewing
 ), sales AS (
 SELECT o.* FROM public.program_orders o WHERE o.trainer_id=actor
 AND o.paid_at>=p_start AND o.paid_at<p_end AND o.intent_id IS NOT NULL
 AND o.status IN ('paid','refunded')
 ), sale_counts AS (
 SELECT count(*) AS paid_orders,count(*) FILTER(WHERE refunded_cents>=price_cents) AS fully_refunded,
 count(*) FILTER(WHERE refunded_cents>0 AND refunded_cents<price_cents) AS partly_refunded,
 count(*) FILTER(WHERE refund_pending OR EXISTS(SELECT 1 FROM public.program_disputes d WHERE d.order_id=s.id AND d.status IN ('open','lost'))) AS flagged,
 count(*) FILTER(WHERE status='paid' AND refunded_cents<price_cents AND NOT refund_pending
 AND NOT EXISTS(SELECT 1 FROM public.program_disputes d WHERE d.order_id=s.id AND d.status IN ('open','lost'))) AS retained
 FROM sales s
 )
 SELECT jsonb_build_object(
 'reportedWatchMinutes',CASE WHEN v.viewers>=10 THEN floor(v.seconds/600.0)::bigint*10 END,
 'nearEndPercent',CASE WHEN v.viewers>=10 THEN floor(20.0*v.near_end/nullif(v.sessions,0))::integer*5 END,
 'paidProgramOrders',s.paid_orders,'fullyRefundedOrders',s.fully_refunded,
 'partlyRefundedOrders',s.partly_refunded,'flaggedOrders',s.flagged,'retainedPaidOrders',s.retained
 ) FROM view_counts v CROSS JOIN sale_counts s
 );
END;
$outcomes$;
REVOKE ALL ON FUNCTION public.creator_content_outcomes(uuid,timestamptz,timestamptz) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.creator_content_outcomes(uuid,timestamptz,timestamptz) TO authenticated;
COMMIT;
