BEGIN;
-- A private derived activity journal, not a new attendance or settlement source.
-- No content names, trainer identities, raw media identifiers or checkout IDs.
CREATE FUNCTION public.my_platform_activity_days(p_owner uuid,p_before date DEFAULT NULL)
RETURNS TABLE(activity_day date,workouts integer,live_entries integer,private_deliveries integer,program_steps integer,program_downloads integer)
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path='' AS $history$
DECLARE today date:=(now() AT TIME ZONE 'UTC')::date;
BEGIN
 IF p_owner IS NULL OR p_owner IS DISTINCT FROM auth.uid() OR NOT public.account_can_act(p_owner,false)
 OR NOT EXISTS(SELECT 1 FROM public.profiles p WHERE p.id=p_owner AND p.role='member')
 THEN RAISE EXCEPTION 'Member account required' USING ERRCODE='42501'; END IF;
 IF p_before IS NOT NULL AND (NOT isfinite(p_before) OR p_before>today+1)
 THEN RAISE EXCEPTION 'Invalid history cursor' USING ERRCODE='22023'; END IF;
 RETURN QUERY
 WITH live_records AS (
 SELECT a.session_id,a.first_joined_at AS event_at FROM public.live_room_access a WHERE a.user_id=p_owner AND a.first_joined_at<=now()
 UNION ALL SELECT a.session_id,a.attended_at FROM public.subscriber_live_access a WHERE a.user_id=p_owner AND a.attended_at<=now()
 ), events AS (
 SELECT 'live'::text AS kind,min(event_at) AS event_at FROM live_records GROUP BY session_id
 UNION ALL SELECT 'private',min(a.delivered_at) FROM public.private_session_access a
 WHERE a.member_id=p_owner AND a.delivered_at<=now() GROUP BY a.trainer_id,a.starts_at
 UNION ALL SELECT 'workout',p.updated_at FROM public.member_workout_playback_progress p
 WHERE p.user_id=p_owner AND p.completed AND p.updated_at<=now()
 UNION ALL SELECT 'step',g.resumed_at FROM public.program_progress g
 WHERE g.user_id=p_owner AND g.completed AND g.resumed_at<=now()
 UNION ALL SELECT 'download',g.updated_at FROM public.program_download_progress g
 WHERE g.user_id=p_owner AND g.completed AND g.updated_at<=now()
 ), dated AS (
 SELECT e.kind,(e.event_at AT TIME ZONE 'UTC')::date AS day FROM events e
 )
 SELECT d.day,count(*) FILTER(WHERE d.kind='workout')::integer,
 count(*) FILTER(WHERE d.kind='live')::integer,count(*) FILTER(WHERE d.kind='private')::integer,
 count(*) FILTER(WHERE d.kind='step')::integer,count(*) FILTER(WHERE d.kind='download')::integer
 FROM dated d WHERE p_before IS NULL OR d.day<p_before GROUP BY d.day ORDER BY d.day DESC LIMIT 31;
END;
$history$;
REVOKE ALL ON FUNCTION public.my_platform_activity_days(uuid,date) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.my_platform_activity_days(uuid,date) TO authenticated;
COMMIT;
