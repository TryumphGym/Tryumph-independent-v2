BEGIN;

CREATE FUNCTION public.my_open_classrooms(p_owner uuid)
RETURNS TABLE(id uuid,title text,starts_at timestamptz,status text,minutes integer)
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path='' AS $$
BEGIN
  IF p_owner IS NULL OR p_owner IS DISTINCT FROM auth.uid()
    OR NOT public.trainer_is_eligible(p_owner,true)
  THEN RAISE EXCEPTION 'Eligible trainer account required' USING ERRCODE='42501'; END IF;

  RETURN QUERY
    SELECT s.id,s.title,s.starts_at,s.status,s.minutes
    FROM public.live_sessions s
    WHERE s.trainer_id=p_owner AND s.status IN ('scheduled','live') AND s.minutes>0
      AND statement_timestamp() BETWEEN s.starts_at-interval '10 minutes'
        AND s.starts_at+(s.minutes::bigint+15)*interval '1 minute'
    ORDER BY CASE WHEN s.status='live' THEN 0 ELSE 1 END,s.starts_at,s.id
    LIMIT 20;
END $$;
REVOKE ALL ON FUNCTION public.my_open_classrooms(uuid) FROM PUBLIC,anon,authenticated,service_role;
GRANT EXECUTE ON FUNCTION public.my_open_classrooms(uuid) TO authenticated;
COMMIT;
