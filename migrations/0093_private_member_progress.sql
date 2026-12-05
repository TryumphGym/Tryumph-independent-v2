BEGIN;

CREATE TABLE public.member_progress_entries (
  user_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  id uuid NOT NULL,
  metric text NOT NULL,
  measured_on date NOT NULL CHECK (isfinite(measured_on) AND measured_on >= DATE '1900-01-01'),
  label text NOT NULL DEFAULT '',
  value numeric(10,3),
  repetitions integer,
  minutes numeric(8,2),
  created_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (user_id, id),
  CHECK (
    CASE metric
      WHEN 'weight' THEN label = '' AND value IS NOT NULL AND value BETWEEN 0.1 AND 700
        AND repetitions IS NULL AND minutes IS NULL
      WHEN 'body_measurement' THEN label IN ('waist', 'hips', 'chest', 'upper_arm', 'thigh')
        AND value IS NOT NULL AND value BETWEEN 0.1 AND 500 AND repetitions IS NULL AND minutes IS NULL
      WHEN 'strength' THEN length(btrim(label)) BETWEEN 1 AND 80 AND value IS NOT NULL
        AND value BETWEEN 0 AND 2000 AND repetitions IS NOT NULL AND repetitions BETWEEN 1 AND 999
        AND minutes IS NULL
      WHEN 'endurance' THEN label = '' AND value IS NOT NULL AND value BETWEEN 0.001 AND 2000
        AND repetitions IS NULL AND minutes IS NOT NULL AND minutes BETWEEN 0.01 AND 1440
      WHEN 'energy' THEN label = '' AND value IS NOT NULL AND value BETWEEN 1 AND 5
        AND value = trunc(value) AND repetitions IS NULL AND minutes IS NULL
      WHEN 'victory' THEN length(btrim(label)) BETWEEN 1 AND 200
        AND value IS NULL AND repetitions IS NULL AND minutes IS NULL
      ELSE false
    END
  )
);

CREATE INDEX member_progress_recent
  ON public.member_progress_entries (user_id, metric, measured_on DESC, created_at DESC, id DESC);
ALTER TABLE public.member_progress_entries ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.member_progress_entries FROM PUBLIC, anon, authenticated;
GRANT SELECT ON public.member_progress_entries TO authenticated;
CREATE POLICY member_progress_owner_read ON public.member_progress_entries
  FOR SELECT TO authenticated USING (user_id = (SELECT auth.uid()));

CREATE FUNCTION public.save_member_progress_entry(
  p_id uuid, p_metric text, p_measured_on date, p_label text DEFAULT '',
  p_value numeric DEFAULT NULL, p_repetitions integer DEFAULT NULL, p_minutes numeric DEFAULT NULL
) RETURNS void
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_temp AS $$
DECLARE member uuid := auth.uid();
BEGIN
  IF member IS NULL OR NOT EXISTS (
    SELECT 1 FROM profiles p WHERE p.id = member AND p.role = 'member'
  ) OR NOT account_can_act(member, false) THEN
    RAISE EXCEPTION 'Member account required';
  END IF;
  -- A member east of UTC can be one calendar day ahead of the database.
  IF p_measured_on > (now() AT TIME ZONE 'UTC')::date + 1 THEN
    RAISE EXCEPTION 'Measurement date is in the future';
  END IF;
  INSERT INTO member_progress_entries (
    user_id, id, metric, measured_on, label, value, repetitions, minutes
  )
  VALUES (member, p_id, p_metric, p_measured_on, btrim(p_label), p_value, p_repetitions, p_minutes)
  ON CONFLICT (user_id, id) DO UPDATE SET
    metric = excluded.metric, measured_on = excluded.measured_on, label = excluded.label,
    value = excluded.value, repetitions = excluded.repetitions, minutes = excluded.minutes;
END
$$;

CREATE FUNCTION public.delete_member_progress_entry(p_id uuid) RETURNS void
LANGUAGE sql SECURITY DEFINER SET search_path = public, pg_temp AS $$
  DELETE FROM member_progress_entries WHERE user_id = auth.uid() AND id = p_id
$$;

REVOKE ALL ON FUNCTION public.save_member_progress_entry(uuid, text, date, text, numeric, integer, numeric),
  public.delete_member_progress_entry(uuid) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.save_member_progress_entry(uuid, text, date, text, numeric, integer, numeric),
  public.delete_member_progress_entry(uuid) TO authenticated;

COMMIT;
