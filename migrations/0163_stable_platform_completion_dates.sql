BEGIN;

-- A completion mark is user-reported, never verified exercise or billing.
-- Keep the last known journal date for legacy marks separate from newly
-- observed transitions so older dates are never presented as exact.
ALTER TABLE public.member_workout_playback_progress
  ADD COLUMN completion_marked_at timestamptz,
  ADD COLUMN legacy_completion_activity_at timestamptz;
ALTER TABLE public.program_progress
  ADD COLUMN completion_marked_at timestamptz,
  ADD COLUMN legacy_completion_activity_at timestamptz;
ALTER TABLE public.program_download_progress
  ADD COLUMN completion_marked_at timestamptz,
  ADD COLUMN legacy_completion_activity_at timestamptz;

UPDATE public.member_workout_playback_progress
SET legacy_completion_activity_at = updated_at WHERE completed AND updated_at <= now();
UPDATE public.program_progress
SET legacy_completion_activity_at = resumed_at WHERE completed AND resumed_at <= now();
UPDATE public.program_download_progress
SET legacy_completion_activity_at = updated_at WHERE completed AND updated_at <= now();

CREATE FUNCTION public.stamp_private_completion_mark()
RETURNS trigger LANGUAGE plpgsql SET search_path = '' AS $$
BEGIN
  IF NOT NEW.completed THEN
    NEW.completion_marked_at := NULL;
    NEW.legacy_completion_activity_at := NULL;
  ELSIF TG_OP = 'UPDATE' AND OLD.completed THEN
    NEW.completion_marked_at := OLD.completion_marked_at;
    NEW.legacy_completion_activity_at := OLD.legacy_completion_activity_at;
  ELSE
    NEW.completion_marked_at := pg_catalog.clock_timestamp();
    NEW.legacy_completion_activity_at := NULL;
  END IF;
  RETURN NEW;
END;
$$;
REVOKE ALL ON FUNCTION public.stamp_private_completion_mark() FROM PUBLIC, anon, authenticated;

CREATE TRIGGER stamp_private_completion_mark BEFORE INSERT OR UPDATE
ON public.member_workout_playback_progress FOR EACH ROW EXECUTE FUNCTION public.stamp_private_completion_mark();
CREATE TRIGGER stamp_private_completion_mark BEFORE INSERT OR UPDATE
ON public.program_progress FOR EACH ROW EXECUTE FUNCTION public.stamp_private_completion_mark();
CREATE TRIGGER stamp_private_completion_mark BEFORE INSERT OR UPDATE
ON public.program_download_progress FOR EACH ROW EXECUTE FUNCTION public.stamp_private_completion_mark();

CREATE OR REPLACE FUNCTION public.my_platform_activity_days(p_owner uuid,p_before date DEFAULT NULL)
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
 UNION ALL SELECT 'workout',coalesce(p.completion_marked_at,p.legacy_completion_activity_at) FROM public.member_workout_playback_progress p
 WHERE p.user_id=p_owner AND p.completed
 UNION ALL SELECT 'step',coalesce(g.completion_marked_at,g.legacy_completion_activity_at) FROM public.program_progress g
 WHERE g.user_id=p_owner AND g.completed
 UNION ALL SELECT 'download',coalesce(g.completion_marked_at,g.legacy_completion_activity_at) FROM public.program_download_progress g
 WHERE g.user_id=p_owner AND g.completed
 ), dated AS (
 SELECT e.kind,(e.event_at AT TIME ZONE 'UTC')::date AS day FROM events e WHERE e.event_at <= statement_timestamp()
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
