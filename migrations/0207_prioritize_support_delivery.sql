BEGIN;

CREATE FUNCTION public.read_prioritized_support_delivery(p_scope text)
RETURNS TABLE (
  request_id uuid, topic text, status text, attempts integer,
  created_at timestamptz, lease_until timestamptz
)
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path='' AS $$
BEGIN
  IF p_scope IS NULL OR p_scope NOT IN ('urgent','all','failed','stale') THEN
    RAISE EXCEPTION 'Invalid support queue scope' USING ERRCODE='22023';
  END IF;
  RETURN QUERY
    SELECT r.request_id,r.topic,r.status,r.attempts,r.created_at,r.lease_until
    FROM public.contact_delivery_requests r
    WHERE r.status IN ('pending','failed')
      AND (p_scope<>'urgent' OR r.topic IN ('Report safety or abuse','Billing question','Refund request'))
      AND (p_scope<>'failed' OR r.status='failed')
      AND (p_scope<>'stale' OR (r.status='pending' AND r.lease_until<=statement_timestamp()))
    ORDER BY CASE
      WHEN r.topic='Report safety or abuse' THEN 0
      WHEN r.topic IN ('Billing question','Refund request') THEN 1
      ELSE 2 END,
      r.created_at,r.request_id
    LIMIT 51;
END $$;

REVOKE ALL ON FUNCTION public.read_prioritized_support_delivery(text) FROM PUBLIC,anon,authenticated,service_role;
GRANT EXECUTE ON FUNCTION public.read_prioritized_support_delivery(text) TO service_role;
COMMIT;
