BEGIN;
-- Browser-observed public listing impressions and matched detail opens.
-- No raw query, preference, health, contact, or member ID is stored.
CREATE TABLE public.public_discovery_observations (
 trainer_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
 source text NOT NULL CHECK(source IN ('workouts','programs','live')),
 item_id uuid NOT NULL,
 day date NOT NULL DEFAULT (now() AT TIME ZONE 'UTC')::date,
 member_key text NOT NULL,
 opened boolean NOT NULL DEFAULT false,
 PRIMARY KEY(trainer_id,source,item_id,day,member_key)
);
CREATE INDEX public_discovery_observations_day ON public.public_discovery_observations(day);
ALTER TABLE public.public_discovery_observations ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.public_discovery_observations FROM PUBLIC,anon,authenticated,service_role;
CREATE FUNCTION public.observe_public_discovery(p_owner uuid,p_source text,p_item uuid,p_open boolean)
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
DECLARE trainer uuid; member_hash text; today date:=(now() AT TIME ZONE 'UTC')::date;
BEGIN
 IF p_owner IS NULL OR p_owner IS DISTINCT FROM auth.uid() OR p_item IS NULL OR p_open IS NULL
 OR NOT public.account_can_act(p_owner,false) OR public.has_role(p_owner,'admin')
 OR NOT EXISTS(SELECT 1 FROM public.profiles WHERE id=p_owner AND role='member') THEN RETURN; END IF;
 IF p_source='workouts' THEN
  SELECT user_id INTO trainer FROM public.public_workout_catalog WHERE id=p_item AND access_scope='public';
 ELSIF p_source='programs' THEN
  SELECT trainer_id INTO trainer FROM public.discoverable_programs WHERE id=p_item;
 ELSIF p_source='live' THEN
  SELECT trainer_id INTO trainer FROM public.discoverable_lives WHERE id=p_item AND session_type='scheduled'
   AND status IN ('scheduled','live') AND starts_at+minutes*interval '1 minute'>now();
 ELSE RETURN; END IF;
 IF trainer IS NULL OR trainer=p_owner THEN RETURN; END IF;
 SELECT encode(sha256(convert_to(salt||':public-discovery-observation:'||trainer::text||':'||p_source||':'||p_owner::text,'UTF8')),'hex')
 INTO member_hash FROM public.discovery_privacy WHERE singleton;
 IF member_hash IS NULL THEN RETURN; END IF;
 IF p_open THEN
  UPDATE public.public_discovery_observations SET opened=true
  WHERE trainer_id=trainer AND source=p_source AND item_id=p_item AND day=today AND member_key=member_hash;
 ELSE
  -- Bounded collection per trainer/source/member/day; repeated views are idempotent.
  PERFORM pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtext(member_hash));
  IF (SELECT count(*) FROM public.public_discovery_observations WHERE trainer_id=trainer AND source=p_source AND day=today AND member_key=member_hash)>=200 THEN RETURN; END IF;
  INSERT INTO public.public_discovery_observations(trainer_id,source,item_id,member_key)
   VALUES(trainer,p_source,p_item,member_hash) ON CONFLICT DO NOTHING;
 END IF;
END;
$$;
CREATE FUNCTION public.creator_public_discovery_report(p_owner uuid,p_days integer)
RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path='' AS $$
DECLARE today date:=(now() AT TIME ZONE 'UTC')::date;
BEGIN
 IF p_owner IS NULL OR p_owner IS DISTINCT FROM auth.uid() OR NOT public.trainer_is_eligible(p_owner,false)
 OR p_days IS NULL OR p_days NOT IN (7,30,90) THEN RAISE EXCEPTION 'Verified trainer and supported reporting period required' USING ERRCODE='42501'; END IF;
 RETURN (
 WITH members AS (
 SELECT source,member_key,bool_or(opened) AS opened FROM public.public_discovery_observations
 WHERE trainer_id=p_owner AND day>=today-p_days AND day<today GROUP BY source,member_key
 ), totals AS (
 SELECT source,count(*) AS viewers,count(*) FILTER(WHERE opened) AS opens FROM members GROUP BY source
 ), sources AS (SELECT unnest(ARRAY['workouts','programs','live']) AS source)
 SELECT jsonb_build_object('from',today-p_days,'until',today,'rows',jsonb_agg(jsonb_build_object(
 'source',s.source,'impressedMembers',CASE WHEN t.viewers>=20 THEN t.viewers/10*10 END,
 'openingMembers',CASE WHEN t.opens>=20 AND t.viewers-t.opens>=20 THEN t.opens/10*10 END,
 'openRateFloor',CASE WHEN t.opens>=20 AND t.viewers-t.opens>=20 THEN (100*t.opens/t.viewers)/10*10 END
 ) ORDER BY s.source)) FROM sources s LEFT JOIN totals t ON t.source=s.source
 );
END;
$$;
ALTER FUNCTION public.purge_discovery_demand() RENAME TO purge_discovery_demand_v186;
REVOKE ALL ON FUNCTION public.purge_discovery_demand_v186() FROM PUBLIC,anon,authenticated,service_role;
CREATE FUNCTION public.purge_discovery_demand()
RETURNS bigint LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
DECLARE previous_count bigint; removed bigint;
BEGIN
 previous_count:=public.purge_discovery_demand_v186();
 DELETE FROM public.public_discovery_observations WHERE day<(now() AT TIME ZONE 'UTC')::date-90;
 GET DIAGNOSTICS removed=ROW_COUNT;
 RETURN previous_count+removed;
END;
$$;
REVOKE ALL ON FUNCTION public.observe_public_discovery(uuid,text,uuid,boolean),public.creator_public_discovery_report(uuid,integer),public.purge_discovery_demand() FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.observe_public_discovery(uuid,text,uuid,boolean),public.creator_public_discovery_report(uuid,integer) TO authenticated;
GRANT EXECUTE ON FUNCTION public.purge_discovery_demand() TO service_role;
COMMIT;
