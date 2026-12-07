BEGIN;
CREATE FUNCTION public.founder_trainer_activity_snapshot(p_today date)
RETURNS jsonb LANGUAGE sql STABLE SECURITY DEFINER SET search_path = '' AS $$
  WITH trainers AS (
    SELECT p.id, (p.created_at AT TIME ZONE 'UTC')::date AS signup_day
    FROM public.profiles p
    WHERE p.role = 'trainer' AND p.created_at < ((p_today + 1)::timestamp AT TIME ZONE 'UTC')
      AND NOT EXISTS (SELECT 1 FROM public.user_roles r WHERE r.user_id = p.id AND r.role = 'admin')
  ), visits AS (
    SELECT user_id, (created_at AT TIME ZONE 'UTC')::date AS visit_day
    FROM public.account_activity_days
    WHERE created_at >= ((p_today - 43)::timestamp AT TIME ZONE 'UTC')
      AND created_at < ((p_today + 1)::timestamp AT TIME ZONE 'UTC')
  ), cohort AS (
    SELECT t.id,
      coalesce(bool_or(v.visit_day < t.signup_day + 7), false) AS activated,
      coalesce(bool_or(v.visit_day >= t.signup_day + 7), false) AS returned
    FROM trainers t LEFT JOIN visits v ON v.user_id = t.id
      AND v.visit_day BETWEEN t.signup_day AND t.signup_day + 13
    WHERE t.signup_day BETWEEN p_today - 43 AND p_today - 14
    GROUP BY t.id
  ), counts AS (
    SELECT count(*) AS signups, count(*) FILTER (WHERE activated) AS activated,
      count(*) FILTER (WHERE activated AND returned) AS returned FROM cohort
  )
  SELECT jsonb_build_object(
    'registeredTrainers', (SELECT count(*) FROM trainers),
    'activeTrainers30d', (SELECT count(DISTINCT t.id) FROM trainers t JOIN visits v ON v.user_id = t.id WHERE v.visit_day >= greatest(t.signup_day, p_today - 29)),
    'cohortStart', p_today - 43,
    'cohortEnd', p_today - 14,
    'cohort', CASE WHEN signups >= 10 THEN jsonb_build_object(
      'signups', signups, 'activated', activated,
      'returned', CASE WHEN activated >= 10 THEN returned END
    ) END
  ) FROM counts;
$$;
REVOKE ALL ON FUNCTION public.founder_trainer_activity_snapshot(date) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.founder_trainer_activity_snapshot(date) TO service_role;
COMMIT;
