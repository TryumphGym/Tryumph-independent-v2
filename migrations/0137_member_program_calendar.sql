BEGIN;
-- Suggested day-by-day program activities, not bookings or confirmed workouts.
CREATE FUNCTION public.list_member_program_calendar(p_owner uuid,p_from date,p_until date)
RETURNS TABLE (edition_id uuid, step_id uuid, activity_day date, program_title text, workout_title text, completed boolean)
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = '' AS $$
DECLARE actor uuid := auth.uid();
BEGIN
  IF actor IS NULL OR actor IS DISTINCT FROM p_owner OR NOT public.account_can_act(actor,false)
    OR NOT EXISTS (SELECT 1 FROM public.profiles WHERE id=actor AND role='member')
    OR p_from IS NULL OR p_until IS NULL OR NOT isfinite(p_from) OR NOT isfinite(p_until)
    OR p_until <= p_from OR p_until-p_from > 93
  THEN RAISE EXCEPTION 'Member and bounded date range required'; END IF;
  RETURN QUERY
  WITH enrollment_candidates AS (
    SELECT n.edition_id,n.starts_at AS anchor FROM public.program_enrollments n
      WHERE n.user_id=actor AND n.state='active' AND (n.expires_at IS NULL OR n.expires_at>now())
    UNION ALL
    SELECT n.edition_id,n.created_at FROM public.program_subscription_enrollments n WHERE n.user_id=actor
  ), enrolled AS (
    SELECT n.edition_id,min(n.anchor) AS anchor FROM enrollment_candidates n
    WHERE public.creator_program_access(actor,n.edition_id) GROUP BY n.edition_id
  ), activities AS (
    SELECT e.id AS edition, (s.value->>'id')::uuid AS step,
      (n.anchor AT TIME ZONE 'UTC')::date + ((w.ordinality-1)*7+d.ordinality-1)::integer AS day,
      coalesce(nullif(e.document->>'title',''),'Program') AS program_name,
      coalesce(nullif(s.value->>'title',''),'Program workout') AS workout_name
    FROM enrolled n JOIN public.program_editions e ON e.id=n.edition_id
      CROSS JOIN LATERAL jsonb_array_elements(e.document->'weeks') WITH ORDINALITY w(value,ordinality)
      CROSS JOIN LATERAL jsonb_array_elements(w.value->'days') WITH ORDINALITY d(value,ordinality)
      CROSS JOIN LATERAL jsonb_array_elements(d.value->'workouts') s(value)
    WHERE e.review_status='approved'
  )
  SELECT a.edition,a.step,a.day,a.program_name,a.workout_name,coalesce(g.completed,false)
    FROM activities a LEFT JOIN public.program_progress g ON g.user_id=actor AND g.edition_id=a.edition AND g.step_id=a.step
    WHERE a.day>=p_from AND a.day<p_until
    ORDER BY a.day,a.edition,a.step;
END;
$$;
REVOKE ALL ON FUNCTION public.list_member_program_calendar(uuid,date,date) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.list_member_program_calendar(uuid,date,date) TO authenticated;
COMMIT;
