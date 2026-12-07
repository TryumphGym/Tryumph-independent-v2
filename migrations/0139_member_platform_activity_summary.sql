BEGIN;

-- Derive private activity totals from existing records, without touching billing,
-- attendance, rewards, or the manual workout journal.
CREATE FUNCTION public.my_platform_activity_summary(p_owner uuid)
RETURNS TABLE (kind text, week_count integer, month_count integer, lifetime_count integer)
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = '' AS $$
DECLARE
  actor uuid := auth.uid();
  today date := (now() AT TIME ZONE 'UTC')::date;
BEGIN
  IF actor IS NULL OR actor IS DISTINCT FROM p_owner OR NOT public.account_can_act(actor,false)
    OR NOT EXISTS (SELECT 1 FROM public.profiles p WHERE p.id=actor AND p.role='member')
  THEN RAISE EXCEPTION 'Member account required' USING ERRCODE='42501'; END IF;
  RETURN QUERY
  WITH kinds(label) AS (VALUES ('workout_viewing'::text),('live_attendance'),('private_delivery'),('program_completion')),
  live_records AS (
    SELECT a.session_id,a.first_joined_at AS event_at
    FROM public.live_room_access a WHERE a.user_id=actor AND a.first_joined_at IS NOT NULL
    UNION ALL
    SELECT a.session_id,a.attended_at
    FROM public.subscriber_live_access a WHERE a.user_id=actor AND a.attended_at IS NOT NULL
  ), events AS (
    SELECT 'live_attendance'::text AS label, min(event_at) AS event_at
    FROM live_records GROUP BY session_id
    UNION ALL
    SELECT 'private_delivery',min(a.delivered_at)
    FROM public.private_session_access a WHERE a.member_id=actor AND a.delivered_at IS NOT NULL
    GROUP BY a.trainer_id,a.starts_at
    UNION ALL
    SELECT 'workout_viewing',min(p.updated_at)
    FROM public.creator_playbacks p JOIN public.trainer_videos v ON v.id=p.video_id
    WHERE p.user_id=actor AND p.trainer_id<>actor AND v.minutes>0
      AND p.reported_seconds >= v.minutes*60*0.9
    GROUP BY p.video_id,(p.updated_at AT TIME ZONE 'UTC')::date
    UNION ALL
    SELECT 'program_completion',g.resumed_at
    FROM public.program_progress g WHERE g.user_id=actor AND g.completed
  ), dates AS (
    SELECT e.label,(e.event_at AT TIME ZONE 'UTC')::date AS activity_day FROM events e
    WHERE e.event_at<=now()
  )
  SELECT k.label,
    count(*) FILTER (WHERE d.activity_day BETWEEN today-6 AND today)::integer,
    count(*) FILTER (WHERE d.activity_day BETWEEN today-29 AND today)::integer,
    count(*) FILTER (WHERE d.activity_day<=today)::integer
  FROM kinds k LEFT JOIN dates d ON d.label=k.label
  GROUP BY k.label ORDER BY k.label;
END;
$$;
REVOKE ALL ON FUNCTION public.my_platform_activity_summary(uuid) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.my_platform_activity_summary(uuid) TO authenticated;
COMMIT;
