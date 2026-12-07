BEGIN;

CREATE FUNCTION public.founder_member_activity_snapshot(p_today date)
RETURNS jsonb
LANGUAGE sql STABLE SECURITY DEFINER
SET search_path = '' AS $$
  WITH members AS (
    SELECT profile.id, (profile.created_at AT TIME ZONE 'UTC')::date AS signup_day
    FROM public.profiles AS profile
    WHERE profile.role = 'member'
      AND profile.created_at < ((p_today + 1)::timestamp AT TIME ZONE 'UTC')
      AND NOT EXISTS (
        SELECT 1
        FROM public.user_roles AS roles
        WHERE roles.user_id = profile.id AND roles.role = 'admin'
      )
  ), activity AS (
    SELECT activity.user_id, (activity.created_at AT TIME ZONE 'UTC')::date AS visit_day
    FROM public.account_activity_days AS activity
    WHERE activity.created_at >= ((p_today - 43)::timestamp AT TIME ZONE 'UTC')
      AND activity.created_at < ((p_today + 1)::timestamp AT TIME ZONE 'UTC')
  ), activity_totals AS (
    SELECT
      count(DISTINCT member.id) FILTER (WHERE activity.visit_day = p_today) AS daily,
      count(DISTINCT member.id) FILTER (WHERE activity.visit_day >= p_today - 6) AS weekly,
      count(DISTINCT member.id) FILTER (WHERE activity.visit_day >= p_today - 29) AS monthly
    FROM members AS member
    JOIN activity ON activity.user_id = member.id AND activity.visit_day >= member.signup_day
  ), cohort AS (
    SELECT member.id,
      coalesce(bool_or(activity.visit_day < member.signup_day + 7), false) AS activated,
      coalesce(bool_or(activity.visit_day >= member.signup_day + 7), false) AS returned
    FROM members AS member
    LEFT JOIN activity ON activity.user_id = member.id
      AND activity.visit_day BETWEEN member.signup_day AND member.signup_day + 13
    WHERE member.signup_day BETWEEN p_today - 43 AND p_today - 14
    GROUP BY member.id
  ), cohort_totals AS (
    SELECT count(*) AS signups,
      count(*) FILTER (WHERE activated) AS activated,
      count(*) FILTER (WHERE activated AND returned) AS returned
    FROM cohort
  )
  SELECT pg_catalog.jsonb_build_object(
    'registeredMembers', (SELECT count(*) FROM members),
    'dailyActiveMembers', daily,
    'weeklyActiveMembers', weekly,
    'monthlyActiveMembers', monthly,
    'cohortStart', p_today - 43,
    'cohortEnd', p_today - 14,
    'cohort', CASE WHEN signups >= 10 THEN pg_catalog.jsonb_build_object(
      'signups', signups,
      'activated', activated,
      'returned', CASE WHEN activated >= 10 THEN returned END
    ) END
  )
  FROM activity_totals CROSS JOIN cohort_totals
$$;

REVOKE ALL ON FUNCTION public.founder_member_activity_snapshot(date)
  FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.founder_member_activity_snapshot(date)
  TO service_role;

COMMIT;
