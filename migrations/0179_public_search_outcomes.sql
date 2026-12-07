BEGIN;
-- Observed first-page public search outcomes are distinct from catalog supply.
-- No search text, trainer, result IDs, private preferences or precise counts.
CREATE TABLE public.public_search_outcomes (
 member_key text NOT NULL,
 day date NOT NULL DEFAULT (now() AT TIME ZONE 'UTC')::date,
 source text NOT NULL CHECK(source IN ('workouts','programs','live')),
 outcome text NOT NULL CHECK(outcome IN ('zero','sparse','many')),
 PRIMARY KEY(member_key,day,source,outcome)
);
CREATE INDEX public_search_outcomes_period ON public.public_search_outcomes(day,source);
ALTER TABLE public.public_search_outcomes ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.public_search_outcomes FROM PUBLIC,anon,authenticated;
GRANT ALL ON public.public_search_outcomes TO service_role;
CREATE FUNCTION public.record_public_search_outcome(p_owner uuid,p_source text,p_outcome text)
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
DECLARE member_hash text;
BEGIN
 IF p_owner IS NULL OR p_owner IS DISTINCT FROM auth.uid() OR NOT public.account_can_act(p_owner,false)
 OR NOT EXISTS(SELECT 1 FROM public.profiles WHERE id=p_owner AND role='member')
 OR public.has_role(p_owner,'admin') OR p_source IS NULL OR p_source NOT IN ('workouts','programs','live')
 OR p_outcome IS NULL OR p_outcome NOT IN ('zero','sparse','many') THEN RETURN; END IF;
 SELECT encode(sha256(convert_to(salt||p_owner::text,'UTF8')),'hex') INTO member_hash FROM public.discovery_privacy WHERE singleton;
 IF member_hash IS NULL THEN RETURN; END IF;
 INSERT INTO public.public_search_outcomes(member_key,source,outcome) VALUES(member_hash,p_source,p_outcome) ON CONFLICT DO NOTHING;
END $$;
CREATE FUNCTION public.founder_public_search_outcomes(p_days integer DEFAULT 30) RETURNS jsonb
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path='' AS $$
DECLARE result jsonb; today date:=(now() AT TIME ZONE 'UTC')::date;
BEGIN
 IF p_days IS NULL OR p_days NOT IN (7,30,90) THEN RAISE EXCEPTION 'Unsupported reporting period'; END IF;
 WITH events AS (SELECT * FROM public.public_search_outcomes WHERE day>=today-p_days AND day<today),
 counts AS (
 SELECT e.source,count(DISTINCT e.member_key) AS members,
 count(DISTINCT e.member_key) FILTER(WHERE e.outcome='zero') AS zero_members,
 count(DISTINCT e.member_key) FILTER(WHERE e.outcome='sparse') AS sparse_members,
 count(DISTINCT e.member_key) FILTER(WHERE e.outcome='many') AS many_members
 FROM events e GROUP BY e.source HAVING count(DISTINCT e.member_key)>=20
 )
 SELECT jsonb_build_object('days',p_days,'rows',coalesce(jsonb_agg(jsonb_build_object(
 'source',c.source,'members',c.members/10*10,
 'zeroMembers',CASE WHEN c.zero_members>=10 THEN c.zero_members/10*10 END,
 'sparseMembers',CASE WHEN c.sparse_members>=10 THEN c.sparse_members/10*10 END,
 'manyMembers',CASE WHEN c.many_members>=10 THEN c.many_members/10*10 END
 ) ORDER BY c.source),'[]'::jsonb)) INTO result FROM counts c;
 RETURN result;
END $$;
CREATE OR REPLACE FUNCTION public.purge_discovery_demand() RETURNS bigint
LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
DECLARE n bigint; m bigint;
BEGIN
 DELETE FROM public.discovery_demand WHERE day<current_date-90;GET DIAGNOSTICS n=ROW_COUNT;
 DELETE FROM public.public_search_outcomes WHERE day<(now() AT TIME ZONE 'UTC')::date-90;GET DIAGNOSTICS m=ROW_COUNT;
 RETURN n+m;
END $$;
REVOKE ALL ON FUNCTION public.record_public_search_outcome(uuid,text,text),public.founder_public_search_outcomes(integer) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.record_public_search_outcome(uuid,text,text) TO authenticated;
GRANT EXECUTE ON FUNCTION public.founder_public_search_outcomes(integer) TO service_role;
COMMIT;
