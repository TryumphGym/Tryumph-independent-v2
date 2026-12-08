BEGIN;

CREATE TABLE public.public_workout_search_starts (
  trainer_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  day date NOT NULL DEFAULT (now() AT TIME ZONE 'UTC')::date,
  member_key text NOT NULL,
  PRIMARY KEY (trainer_id,day,member_key)
);
CREATE INDEX public_workout_search_starts_retention ON public.public_workout_search_starts(day);
ALTER TABLE public.public_workout_search_starts ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.public_workout_search_starts FROM PUBLIC,anon,authenticated;

CREATE FUNCTION public.record_public_workout_search_start(p_playback uuid)
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
DECLARE
  member uuid := auth.uid();
  trainer uuid;
  member_hash text;
BEGIN
  IF member IS NULL OR NOT public.account_can_act(member,false)
    OR NOT EXISTS (SELECT 1 FROM public.profiles WHERE id=member AND role='member')
    OR public.has_role(member,'admin')
  THEN RETURN; END IF;

  -- Reuse the existing authorized playback. The browser only supplies provenance
  -- for the launch surface, never search text, preferences, or filter values.
  SELECT playback.trainer_id INTO trainer
  FROM public.creator_playbacks AS playback
  JOIN public.public_workout_catalog AS workout ON workout.id=playback.video_id
    AND workout.user_id=playback.trainer_id AND workout.access_scope='public'
  WHERE playback.id=p_playback AND playback.user_id=member
    AND playback.trainer_id<>member AND playback.created_at>now()-interval '5 minutes';
  IF trainer IS NULL THEN RETURN; END IF;

  SELECT encode(sha256(convert_to(
    salt||':public-workout-search-start:'||trainer::text||':'||member::text,'UTF8'
  )),'hex') INTO member_hash FROM public.discovery_privacy WHERE singleton;
  IF member_hash IS NULL THEN RETURN; END IF;

  INSERT INTO public.public_workout_search_starts(trainer_id, member_key)
  VALUES (trainer, member_hash)
  ON CONFLICT DO NOTHING;
END;
$$;

CREATE FUNCTION public.creator_public_workout_search_starts(p_days integer)
RETURNS bigint LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path='' AS $$
DECLARE
  trainer uuid := auth.uid();
  today date := (now() AT TIME ZONE 'UTC')::date;
  cohort bigint;
BEGIN
  IF trainer IS NULL OR NOT public.trainer_is_eligible(trainer,false)
    OR p_days IS NULL OR p_days NOT IN (7,30,90)
  THEN RAISE EXCEPTION 'Verified trainer and supported reporting period required'; END IF;

  SELECT count(DISTINCT member_key) INTO cohort
  FROM public.public_workout_search_starts
  WHERE trainer_id=trainer AND day>=today-p_days AND day<today;
  RETURN CASE WHEN cohort>=20 THEN cohort/10*10 END;
END;
$$;

ALTER FUNCTION public.purge_discovery_demand() RENAME TO purge_discovery_demand_v179;
REVOKE ALL ON FUNCTION public.purge_discovery_demand_v179() FROM PUBLIC,anon,authenticated,service_role;
CREATE FUNCTION public.purge_discovery_demand()
RETURNS bigint LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
DECLARE older bigint; attribution bigint;
BEGIN
  older := public.purge_discovery_demand_v179();
  DELETE FROM public.public_workout_search_starts WHERE day<(now() AT TIME ZONE 'UTC')::date-90;
  GET DIAGNOSTICS attribution = ROW_COUNT;
  RETURN older+attribution;
END;
$$;

REVOKE ALL ON FUNCTION public.record_public_workout_search_start(uuid),
  public.creator_public_workout_search_starts(integer),public.purge_discovery_demand()
  FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.record_public_workout_search_start(uuid),
  public.creator_public_workout_search_starts(integer) TO authenticated;
GRANT EXECUTE ON FUNCTION public.purge_discovery_demand() TO service_role;
COMMIT;
