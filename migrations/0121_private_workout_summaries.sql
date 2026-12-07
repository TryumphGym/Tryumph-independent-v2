BEGIN;

CREATE FUNCTION public.my_manual_workout_summary()
RETURNS TABLE (week_workouts integer, month_workouts integer, lifetime_workouts integer)
LANGUAGE sql STABLE SECURITY INVOKER SET search_path = '' AS $$
  SELECT
    count(*) FILTER (WHERE activity_day >= today - 6 AND activity_day <= today)::integer,
    count(*) FILTER (WHERE activity_day >= today - 29 AND activity_day <= today)::integer,
    count(*) FILTER (WHERE activity_day <= today)::integer
  FROM (
    SELECT coalesce(w.activity_on, (w.logged_at AT TIME ZONE 'UTC')::date) AS activity_day,
      (now() AT TIME ZONE 'UTC')::date AS today
    FROM public.member_workout_log w
    WHERE w.user_id = (SELECT auth.uid())
  ) workouts
$$;

REVOKE ALL ON FUNCTION public.my_manual_workout_summary() FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.my_manual_workout_summary() TO authenticated;

COMMIT;
