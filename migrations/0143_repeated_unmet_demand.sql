BEGIN;
CREATE OR REPLACE FUNCTION public.creator_demand_insights(p_days integer DEFAULT 30,p_audience boolean DEFAULT false) RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path=public,pg_temp AS $$ DECLARE result jsonb;BEGIN
 IF NOT trainer_is_eligible(auth.uid(),false) OR p_days NOT IN (7,30,90) THEN RAISE EXCEPTION 'Verified trainer and supported reporting period required';END IF;
 -- Fixed complete-day windows reduce repeated-query differencing. Ten distinct members per topic,
 -- twenty in the selected cohort. No member keys, dates, raw events or suppressed counts returned.
 WITH cohort AS (SELECT DISTINCT encode(sha256(convert_to(s.salt||p.id::text,'UTF8')),'hex') AS key FROM profiles p CROSS JOIN discovery_privacy s WHERE (coalesce(p.extra->'followed','[]') ? auth.uid()::text OR EXISTS(SELECT 1 FROM creator_playbacks v WHERE v.user_id=p.id AND v.trainer_id=auth.uid() AND v.created_at>=current_date-90))),
 events AS (SELECT * FROM discovery_demand d WHERE d.day>=current_date-p_days AND d.day<current_date AND (NOT p_audience OR d.member_key IN (SELECT key FROM cohort))),
 repeated AS (SELECT source,topic,member_key FROM events WHERE supply=0 GROUP BY source,topic,member_key HAVING count(DISTINCT day)>=2),
 totals AS (SELECT count(DISTINCT member_key) n FROM events),
 topics AS (SELECT source,topic,count(DISTINCT member_key) members,count(DISTINCT member_key) FILTER(WHERE supply=0) zero_members,count(DISTINCT member_key) FILTER(WHERE supply<=3) low_members,round(avg(supply)) available FROM events GROUP BY source,topic HAVING count(DISTINCT member_key)>=10)
 SELECT jsonb_build_object('sufficient',(SELECT n>=20 FROM totals),'rows',CASE WHEN (SELECT n>=20 FROM totals) THEN (SELECT coalesce(jsonb_agg(jsonb_build_object('source',source,'topic',topic,'members',members,'zeroResults',CASE WHEN zero_members>=10 THEN zero_members ELSE NULL END,'lowResults',CASE WHEN low_members>=10 THEN low_members ELSE NULL END,'averageSupply',available,'repeatUnmetMembers', (SELECT CASE WHEN count(*)>=10 THEN count(*)/10*10 END FROM repeated r WHERE r.source=limited.source AND r.topic=limited.topic)) ORDER BY members DESC,source,topic::text),'[]') FROM (SELECT * FROM topics ORDER BY members DESC,source,topic::text LIMIT 30) limited) ELSE '[]'::jsonb END) INTO result;RETURN result;
END $$;

-- Founder-wide aggregates reuse the existing allowlisted telemetry, never raw
-- search strings, private profile data, member keys or individual events.
CREATE FUNCTION public.founder_demand_snapshot(p_days integer DEFAULT 30)
RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path='' AS $$
DECLARE result jsonb;
BEGIN
  IF p_days IS NULL OR p_days NOT IN (7,30,90) THEN RAISE EXCEPTION 'Unsupported reporting period'; END IF;
  WITH events AS (SELECT * FROM public.discovery_demand WHERE day>=current_date-p_days AND day<current_date),
  total AS (SELECT count(DISTINCT member_key) AS members FROM events),
  repeated AS (SELECT source,topic,member_key FROM events WHERE supply=0 GROUP BY source,topic,member_key HAVING count(DISTINCT day)>=2),
  topics AS (
    SELECT source,topic,count(DISTINCT member_key) members,
      count(DISTINCT member_key) FILTER(WHERE supply=0) zero_members,
      count(DISTINCT member_key) FILTER(WHERE supply<=3) low_members,
      round(avg(supply)) average_supply
    FROM events GROUP BY source,topic HAVING count(DISTINCT member_key)>=10
  ),
  ranked AS (SELECT * FROM topics ORDER BY zero_members DESC,low_members DESC,members DESC,source,topic::text LIMIT 20)
  SELECT jsonb_build_object('days',p_days,'sufficient',(SELECT members>=20 FROM total),
    'rows',CASE WHEN (SELECT members>=20 FROM total) THEN
      (SELECT coalesce(jsonb_agg(jsonb_build_object('source',ranked.source,'topic',ranked.topic,'members',members/10*10,
      'zeroResults',CASE WHEN zero_members>=10 THEN zero_members/10*10 END,
      'lowResults',CASE WHEN low_members>=10 THEN low_members/10*10 END,
      'averageSupply',average_supply,
      'repeatUnmetMembers',(SELECT CASE WHEN count(*)>=10 THEN count(*)/10*10 END FROM repeated r WHERE r.source=ranked.source AND r.topic=ranked.topic))
      ORDER BY zero_members DESC,low_members DESC,members DESC,source,topic::text),'[]'::jsonb) FROM ranked)
    ELSE '[]'::jsonb END) INTO result;
  RETURN result;
END;
$$;
REVOKE ALL ON FUNCTION public.founder_demand_snapshot(integer) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.founder_demand_snapshot(integer) TO service_role;
COMMIT;
