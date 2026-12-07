BEGIN;

CREATE FUNCTION public.founder_trainer_product_retention(p_today date)
RETURNS jsonb
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = '' AS $$
BEGIN
  IF p_today IS NULL OR NOT isfinite(p_today)
    OR p_today > (now() AT TIME ZONE 'UTC')::date THEN
    RAISE EXCEPTION 'Valid reporting day required' USING ERRCODE = '22023';
  END IF;

  RETURN (
    WITH trainers AS (
      SELECT id, created_at
      FROM public.profiles p
      WHERE p.role = 'trainer'
        AND NOT EXISTS (
          SELECT 1 FROM public.user_roles r WHERE r.user_id = p.id AND r.role = 'admin'
        )
    ), actions AS (
      SELECT user_id AS trainer_id, reviewed_at AS action_at
      FROM public.trainer_videos
      WHERE review_status = 'approved' AND access_scope = 'public'
      UNION ALL
      SELECT p.trainer_id, e.reviewed_at
      FROM public.program_editions e
      JOIN public.trainer_programs p ON p.id = e.program_id
      WHERE e.review_status = 'approved' AND NOT p.blocked
      UNION ALL
      SELECT s.trainer_id, a.first_joined_at
      FROM public.live_sessions s
      JOIN public.live_room_access a ON a.session_id = s.id AND a.user_id <> s.trainer_id
      WHERE s.status = 'ended'
      UNION ALL
      SELECT s.trainer_id, a.attended_at
      FROM public.live_sessions s
      JOIN public.subscriber_live_access a ON a.session_id = s.id AND a.user_id <> s.trainer_id
      WHERE s.status = 'ended'
      UNION ALL
      SELECT trainer_id, delivered_at
      FROM public.private_session_access
      WHERE member_id <> trainer_id
    ), days AS (
      SELECT DISTINCT a.trainer_id, (a.action_at AT TIME ZONE 'UTC')::date AS day
      FROM actions a
      JOIN trainers t ON t.id = a.trainer_id AND a.action_at >= t.created_at
      WHERE a.action_at < ((p_today + 1)::timestamp AT TIME ZONE 'UTC')
    ), first_actions AS (
      SELECT trainer_id, min(day) AS first_day FROM days GROUP BY trainer_id
    ), cohort AS (
      SELECT f.trainer_id, EXISTS (
        SELECT 1 FROM days d WHERE d.trainer_id = f.trainer_id
          AND d.day BETWEEN f.first_day + 7 AND f.first_day + 13
      ) AS returned
      FROM first_actions f
      WHERE f.first_day BETWEEN p_today - 43 AND p_today - 14
    )
    SELECT jsonb_build_object(
      'cohortStart', p_today - 43,
      'cohortEnd', p_today - 14,
      'cohort', CASE WHEN count(*) >= 10 THEN jsonb_build_object(
        'activated', count(*), 'returned', count(*) FILTER (WHERE returned)
      ) END
    ) FROM cohort
  );
END;
$$;

REVOKE ALL ON FUNCTION public.founder_trainer_product_retention(date)
  FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.founder_trainer_product_retention(date) TO service_role;

COMMIT;
