BEGIN;
-- Only a fixed topic is stored; message text, email, IP and tokens stay out of
-- operational analytics. Older delivery records retain an unknown topic.
ALTER TABLE public.contact_delivery_requests ADD COLUMN topic text
  CHECK (topic IN ('General question','Support request','Billing question','Technical problem',
    'Trainer concern','Account access','Content concern','Refund request','Feature request',
    'Trainer onboarding','Report safety or abuse','Privacy or data request','Accessibility',
    'Advertising or partnerships'));

CREATE FUNCTION public.claim_categorized_contact_delivery(
  p_request uuid,p_requester_hash text,p_payload_hash text,p_topic text
) RETURNS text LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
DECLARE result text;
BEGIN
  IF p_topic IS NULL OR p_topic NOT IN ('General question','Support request','Billing question','Technical problem',
    'Trainer concern','Account access','Content concern','Refund request','Feature request',
    'Trainer onboarding','Report safety or abuse','Privacy or data request','Accessibility',
    'Advertising or partnerships') THEN RAISE EXCEPTION 'Unsupported support topic'; END IF;
  result:=public.claim_contact_delivery(p_request,p_requester_hash,p_payload_hash);
  UPDATE public.contact_delivery_requests SET topic=p_topic WHERE request_id=p_request AND topic IS NULL;
  RETURN result;
END;
$$;
REVOKE ALL ON FUNCTION public.claim_categorized_contact_delivery(uuid,text,text,text) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.claim_categorized_contact_delivery(uuid,text,text,text) TO service_role;

CREATE FUNCTION public.founder_support_delivery_summary()
RETURNS jsonb LANGUAGE sql STABLE SECURITY DEFINER SET search_path='' AS $$
  SELECT jsonb_build_object(
    'pending',count(*) FILTER(WHERE status='pending'),
    'failed',count(*) FILTER(WHERE status='failed'),
    'urgentUnconfirmed',count(*) FILTER(WHERE status IN ('pending','failed') AND topic IN ('Report safety or abuse','Refund request','Billing question')),
    'stalePending',count(*) FILTER(WHERE status='pending' AND lease_until<now()),
    'sentLast7Days',count(*) FILTER(WHERE status='sent' AND created_at>=now()-interval '7 days'),
    'byTopic',coalesce((SELECT jsonb_agg(jsonb_build_object('topic',topic,'pending',pending,'failed',failed) ORDER BY priority,topic)
      FROM (SELECT coalesce(topic,'Uncategorized historical requests') AS topic,
        count(*) FILTER(WHERE status='pending') AS pending,count(*) FILTER(WHERE status='failed') AS failed,
        CASE WHEN topic='Report safety or abuse' THEN 0 WHEN topic IN ('Refund request','Billing question') THEN 1 ELSE 2 END AS priority
        FROM public.contact_delivery_requests WHERE status IN ('pending','failed') GROUP BY topic) categories),'[]'::jsonb)
  ) FROM public.contact_delivery_requests
$$;
REVOKE ALL ON FUNCTION public.founder_support_delivery_summary() FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.founder_support_delivery_summary() TO service_role;
COMMIT;
