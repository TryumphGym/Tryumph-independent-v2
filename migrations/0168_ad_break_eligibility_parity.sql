BEGIN;
-- Match the player: no warm-up/cool-down markers, no duplicates or gaps
-- below five minutes. Invalid legacy marker sets are entirely ad-free.
CREATE FUNCTION public.valid_workout_ad_breaks(p_breaks integer[],p_minutes integer)
RETURNS boolean LANGUAGE sql IMMUTABLE SET search_path='' AS $$
 SELECT coalesce(p_minutes>0 AND cardinality(p_breaks)>0 AND array_ndims(p_breaks)=1
 AND array_position(p_breaks,NULL::integer) IS NULL
 AND NOT EXISTS(SELECT 1 FROM unnest(p_breaks) s WHERE s<180 OR s::bigint>=p_minutes::bigint*60 OR s::bigint>p_minutes::bigint*60-120)
 AND NOT EXISTS(SELECT 1 FROM (SELECT s,lag(s) OVER(ORDER BY s) AS previous FROM unnest(p_breaks) s) b WHERE b.s::bigint-b.previous::bigint<300),false);
$$;
REVOKE ALL ON FUNCTION public.valid_workout_ad_breaks(integer[],integer) FROM PUBLIC,anon,authenticated;
CREATE OR REPLACE FUNCTION public.apply_verified_ad_settlement(
 p_network text,p_network_event_id text,p_video_id uuid,p_trainer_id uuid,
 p_break_second integer,p_gross_cents integer,p_fee_cents integer,p_trainer_cents integer)
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
BEGIN
 IF p_gross_cents IS NULL OR p_fee_cents IS NULL OR p_trainer_cents IS NULL
 OR p_gross_cents<0 OR p_fee_cents<0 OR p_fee_cents>p_gross_cents
 OR p_trainer_cents<>floor((p_gross_cents-p_fee_cents)*0.5)::integer
 THEN RAISE EXCEPTION 'Invalid advertising allocation'; END IF;
 IF NOT EXISTS(SELECT 1 FROM public.trainer_videos WHERE id=p_video_id AND user_id=p_trainer_id
 AND review_status='approved' AND p_break_second=ANY(breaks) AND public.valid_workout_ad_breaks(breaks,minutes))
 THEN RAISE EXCEPTION 'Ineligible workout/break'; END IF;
 INSERT INTO public.ad_settlement_events(network,network_event_id,video_id,trainer_id,break_second,gross_cents,fee_cents)
 VALUES(p_network,p_network_event_id,p_video_id,p_trainer_id,p_break_second,p_gross_cents,p_fee_cents)
 ON CONFLICT DO NOTHING;
 IF NOT FOUND THEN RETURN; END IF;
 INSERT INTO public.trainer_earnings(trainer_slug,source,ref,gross_cents,fee_cents,net_cents,share_pct,payout_cents)
 VALUES(p_trainer_id::text,'ads','ad:'||p_network||':'||p_network_event_id,p_gross_cents,p_fee_cents,p_gross_cents-p_fee_cents,50,p_trainer_cents);
END $$;
REVOKE ALL ON FUNCTION public.apply_verified_ad_settlement(text,text,uuid,uuid,integer,integer,integer,integer) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.apply_verified_ad_settlement(text,text,uuid,uuid,integer,integer,integer,integer) TO service_role;
CREATE OR REPLACE FUNCTION public.record_water_break_impression(p_campaign_id uuid,p_video_id uuid,p_break_second integer,p_playback_id uuid,p_viewer_id uuid)
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
BEGIN
 IF NOT EXISTS(SELECT 1 FROM public.water_break_campaigns WHERE id=p_campaign_id AND active AND (start_at IS NULL OR start_at<=now()) AND (end_at IS NULL OR end_at>=now())) THEN RAISE EXCEPTION 'Inactive campaign'; END IF;
 IF NOT EXISTS(SELECT 1 FROM public.trainer_videos WHERE id=p_video_id AND review_status='approved' AND p_break_second=ANY(breaks) AND public.valid_workout_ad_breaks(breaks,minutes))
 THEN RAISE EXCEPTION 'Unapproved workout or break'; END IF;
 INSERT INTO public.water_break_impressions(campaign_id,video_id,break_second,playback_id,viewer_id)
 VALUES(p_campaign_id,p_video_id,p_break_second,p_playback_id,p_viewer_id) ON CONFLICT DO NOTHING;
END $$;
REVOKE ALL ON FUNCTION public.record_water_break_impression(uuid,uuid,integer,uuid,uuid) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.record_water_break_impression(uuid,uuid,integer,uuid,uuid) TO service_role;
COMMIT;
