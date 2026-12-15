BEGIN;

CREATE FUNCTION public.manual_workout_summary_for_account(p_owner uuid)
RETURNS TABLE (week_workouts integer, month_workouts integer, lifetime_workouts integer)
LANGUAGE plpgsql STABLE SECURITY INVOKER SET search_path = ''
AS $$
BEGIN
  IF p_owner IS NULL OR auth.uid() IS DISTINCT FROM p_owner
    OR NOT public.account_can_act(p_owner, false)
  THEN RAISE EXCEPTION 'Expected member account required' USING ERRCODE = '42501'; END IF;

  RETURN QUERY SELECT * FROM public.my_manual_workout_summary();
END;
$$;

REVOKE ALL ON FUNCTION public.manual_workout_summary_for_account(uuid) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.manual_workout_summary_for_account(uuid) TO authenticated;

COMMIT;
