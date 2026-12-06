BEGIN;

ALTER TABLE public.notification_preferences
  ADD COLUMN weekly_progress_summary boolean NOT NULL DEFAULT false,
  ADD COLUMN weekly_motivation boolean NOT NULL DEFAULT false;

CREATE FUNCTION public.queue_optional_member_notices(p_now timestamptz DEFAULT now())
RETURNS integer LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE
  local_time timestamp := p_now AT TIME ZONE 'America/Chicago';
  week_start timestamp := date_trunc('week', local_time);
  iso_day integer := extract(isodow FROM local_time);
  progress_due boolean := iso_day IN (1, 2) AND local_time::time >= TIME '10:00';
  motivation_due boolean := iso_day IN (4, 5) AND local_time::time >= TIME '10:00';
  inserted integer;
BEGIN
  IF NOT (progress_due OR motivation_due) THEN RETURN 0; END IF;

  WITH eligible AS (
    SELECT p.user_id,
      CASE WHEN progress_due THEN 'progress:' ELSE 'motivation:' END ||
        week_start::date::text AS event_key
    FROM public.notification_preferences p
    JOIN public.profiles a ON a.id=p.user_id AND a.role='member'
    WHERE CASE WHEN progress_due THEN p.weekly_progress_summary ELSE p.weekly_motivation END
      AND public.account_can_act(p.user_id, false)
      AND NOT EXISTS (
        SELECT 1 FROM public.account_notifications n
        WHERE n.user_id=p.user_id AND n.event_key =
          CASE WHEN progress_due THEN 'progress:' ELSE 'motivation:' END ||
            week_start::date::text
      )
    ORDER BY p.user_id LIMIT 100
  )
  INSERT INTO public.account_notifications(user_id,event_key,category,body,href)
  SELECT e.user_id,e.event_key,'milestone',
    CASE WHEN progress_due THEN
      'Last week you logged ' || (
        SELECT count(*) FROM public.member_workout_log l
        WHERE l.user_id=e.user_id
          AND l.logged_at >= ((week_start - INTERVAL '1 week') AT TIME ZONE 'America/Chicago')
          AND l.logged_at < (week_start AT TIME ZONE 'America/Chicago')
      ) || ' workout(s). Visit your fitness log whenever you want to see your activity.'
    ELSE 'A little movement can fit into an ordinary day. Choose something that feels right for you.' END,
    '/account'
  FROM eligible e
  ON CONFLICT (user_id,event_key) DO NOTHING;
  GET DIAGNOSTICS inserted = ROW_COUNT;
  RETURN inserted;
END;
$$;

REVOKE ALL ON FUNCTION public.queue_optional_member_notices(timestamptz)
  FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.queue_optional_member_notices(timestamptz)
  TO service_role;

COMMIT;
