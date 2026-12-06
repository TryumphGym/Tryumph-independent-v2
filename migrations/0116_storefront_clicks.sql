BEGIN;

-- UTC day totals only. Never store the visitor, exact time, item, URL, IP or referrer.
CREATE TABLE public.trainer_store_click_days (
  trainer_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  clicked_on date NOT NULL,
  clicks bigint NOT NULL CHECK (clicks > 0),
  PRIMARY KEY (trainer_id, clicked_on)
);
ALTER TABLE public.trainer_store_click_days ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.trainer_store_click_days FROM PUBLIC, anon, authenticated;

CREATE FUNCTION public.record_trainer_store_click(p_item uuid)
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE
  visitor uuid := auth.uid();
  owner_id uuid;
BEGIN
  IF visitor IS NULL OR NOT public.account_can_act(visitor, false) THEN
    RETURN;
  END IF;

  SELECT item.trainer_id INTO owner_id
  FROM public.trainer_store_items item
  WHERE item.id = p_item AND item.published AND item.trainer_id <> visitor
  FOR SHARE;
  IF owner_id IS NULL THEN
    RETURN;
  END IF;

  INSERT INTO public.trainer_store_click_days AS days (trainer_id, clicked_on, clicks)
  VALUES (owner_id, (pg_catalog.now() AT TIME ZONE 'UTC')::date, 1)
  ON CONFLICT (trainer_id, clicked_on) DO UPDATE
  SET clicks = days.clicks + 1;
END;
$$;

CREATE FUNCTION public.my_trainer_store_clicks(p_first_day date, p_last_day date)
RETURNS bigint LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = '' AS $$
DECLARE
  trainer uuid := auth.uid();
BEGIN
  IF trainer IS NULL OR NOT public.account_can_act(trainer, false)
    OR NOT EXISTS (SELECT 1 FROM public.profiles WHERE id = trainer AND role = 'trainer')
    OR p_first_day IS NULL OR p_last_day IS NULL OR p_first_day > p_last_day
    OR p_last_day - p_first_day >= 366 THEN
    RAISE EXCEPTION 'Trainer and valid reporting dates required' USING ERRCODE = '22023';
  END IF;

  RETURN (
    SELECT coalesce(sum(days.clicks), 0)::bigint
    FROM public.trainer_store_click_days days
    WHERE days.trainer_id = trainer AND days.clicked_on BETWEEN p_first_day AND p_last_day
  );
END;
$$;

REVOKE ALL ON FUNCTION public.record_trainer_store_click(uuid),
  public.my_trainer_store_clicks(date,date) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.record_trainer_store_click(uuid),
  public.my_trainer_store_clicks(date,date) TO authenticated;

COMMIT;
