BEGIN;
-- Account-bound reporting, keeping existing aggregate definitions and grants.
CREATE FUNCTION public.creator_business_report_for_account(p_owner uuid,p_start timestamptz,p_end timestamptz)
RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY INVOKER SET search_path='' AS $$
BEGIN
 IF p_owner IS NULL OR p_owner IS DISTINCT FROM auth.uid()
 THEN RAISE EXCEPTION 'Expected trainer account required' USING ERRCODE='42501'; END IF;
 RETURN public.creator_business_metrics_with_viewers(p_start,p_end);
END;
$$;
CREATE FUNCTION public.creator_session_comparison(p_owner uuid,p_start timestamptz,p_end timestamptz)
RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY INVOKER SET search_path='' AS $$
DECLARE current_report jsonb;
BEGIN
 IF p_owner IS NULL OR p_owner IS DISTINCT FROM auth.uid()
 THEN RAISE EXCEPTION 'Expected trainer account required' USING ERRCODE='42501'; END IF;
 current_report:=public.creator_session_summary(p_start,p_end);
 RETURN jsonb_build_object('current',current_report,'previous',public.creator_session_summary(p_start-(p_end-p_start),p_start),
 'previousStart',p_start-(p_end-p_start),'previousEnd',p_start);
END;
$$;
REVOKE ALL ON FUNCTION public.creator_business_report_for_account(uuid,timestamptz,timestamptz),public.creator_session_comparison(uuid,timestamptz,timestamptz) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.creator_business_report_for_account(uuid,timestamptz,timestamptz),public.creator_session_comparison(uuid,timestamptz,timestamptz) TO authenticated;
COMMIT;
