BEGIN;

-- First-party counts only. No visitor information is persisted.
CREATE TABLE public.trainer_profile_visit_days (
  trainer_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  visited_on date NOT NULL,
  visits bigint NOT NULL CHECK (visits > 0),
  PRIMARY KEY (trainer_id, visited_on)
);
ALTER TABLE public.trainer_profile_visit_days ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.trainer_profile_visit_days FROM PUBLIC, anon, authenticated;

CREATE FUNCTION public.record_trainer_profile_visit(p_trainer uuid)
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE
  visitor uuid := auth.uid();
BEGIN
  IF visitor IS NULL OR p_trainer IS NULL OR visitor = p_trainer
    OR NOT public.account_can_act(visitor, false)
    OR NOT public.trainer_is_eligible(p_trainer, false)
  THEN
    RETURN;
  END IF;

  INSERT INTO public.trainer_profile_visit_days AS days (trainer_id, visited_on, visits)
  VALUES (p_trainer, (pg_catalog.now() AT TIME ZONE 'UTC')::date, 1)
  ON CONFLICT (trainer_id, visited_on) DO UPDATE SET visits = days.visits + 1;
END;
$$;

CREATE FUNCTION public.my_trainer_profile_visits(p_first_day date, p_last_day date)
RETURNS bigint LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = '' AS $$
DECLARE
  trainer uuid := auth.uid();
  count_in_period bigint;
BEGIN
  IF trainer IS NULL OR NOT public.account_can_act(trainer, false)
    OR NOT EXISTS (SELECT 1 FROM public.profiles WHERE id = trainer AND role = 'trainer')
    OR p_first_day IS NULL OR p_last_day IS NULL
    OR NOT pg_catalog.isfinite(p_first_day) OR NOT pg_catalog.isfinite(p_last_day)
    OR p_first_day > p_last_day OR p_last_day - p_first_day >= 366
  THEN
    RAISE EXCEPTION 'Trainer and valid reporting dates required' USING ERRCODE = '22023';
  END IF;

  SELECT coalesce(sum(days.visits), 0)::bigint INTO count_in_period
  FROM public.trainer_profile_visit_days AS days
  WHERE days.trainer_id = trainer AND days.visited_on BETWEEN p_first_day AND p_last_day;

  -- Do not expose a small positive count or precise count changes.
  RETURN CASE WHEN count_in_period >= 10 THEN count_in_period / 10 * 10 END;
END;
$$;

REVOKE ALL ON FUNCTION public.record_trainer_profile_visit(uuid),
  public.my_trainer_profile_visits(date,date) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.record_trainer_profile_visit(uuid),
  public.my_trainer_profile_visits(date,date) TO authenticated;

COMMIT;
