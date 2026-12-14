BEGIN;

ALTER FUNCTION public.export_my_account_records(uuid,text,uuid) RENAME TO export_my_account_records_v202;
REVOKE ALL ON FUNCTION public.export_my_account_records_v202(uuid,text,uuid) FROM PUBLIC,anon,authenticated,service_role;

CREATE FUNCTION public.export_my_account_records(p_account uuid,p_section text,p_after uuid DEFAULT NULL)
RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path='' AS $$
DECLARE viewer uuid:=auth.uid(); result jsonb;
BEGIN
  IF p_section IS DISTINCT FROM 'coaching_access' THEN
    RETURN public.export_my_account_records_v202(p_account,p_section,p_after);
  END IF;
  IF viewer IS NULL OR p_account IS DISTINCT FROM viewer
    OR NOT EXISTS(SELECT 1 FROM public.profiles WHERE id=viewer)
  THEN RAISE EXCEPTION 'Account access required' USING ERRCODE='42501'; END IF;

  WITH entries AS MATERIALIZED (
    SELECT id,jsonb_build_object('id',id,'scope',scope,'accessed_at',accessed_at) AS record
    FROM public.coaching_progress_access_log
    WHERE member_id=viewer AND (p_after IS NULL OR id>p_after)
    ORDER BY id LIMIT 101
  ), page AS (
    SELECT id,record FROM entries ORDER BY id LIMIT 100
  )
  SELECT jsonb_build_object('section',p_section,
    'records',coalesce((SELECT jsonb_agg(record ORDER BY id) FROM page),'[]'::jsonb),
    'next_cursor',CASE WHEN (SELECT count(*) FROM entries)>100 THEN (SELECT id FROM page ORDER BY id DESC LIMIT 1) END)
    INTO result;
  RETURN result;
END;
$$;
REVOKE ALL ON FUNCTION public.export_my_account_records(uuid,text,uuid) FROM PUBLIC,anon,authenticated,service_role;
GRANT EXECUTE ON FUNCTION public.export_my_account_records(uuid,text,uuid) TO authenticated;
COMMIT;
