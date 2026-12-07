BEGIN;

CREATE FUNCTION public.save_member_calendar_series(p_ids uuid[], p_title text, p_starts timestamptz[])
RETURNS void
LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE
  member uuid := auth.uid();
  total integer := cardinality(p_ids);
  activity_title text := btrim(p_title);
BEGIN
  IF member IS NULL OR NOT public.account_can_act(member, false)
     OR NOT EXISTS (SELECT 1 FROM public.profiles WHERE id = member AND role = 'member') THEN
    RAISE EXCEPTION 'Member account required' USING ERRCODE = '42501';
  END IF;

  IF total IS NULL OR total NOT BETWEEN 2 AND 12
     OR cardinality(p_starts) IS DISTINCT FROM total
     OR array_ndims(p_ids) <> 1 OR array_ndims(p_starts) <> 1
     OR activity_title IS NULL OR char_length(activity_title) NOT BETWEEN 1 AND 120
     OR (SELECT count(DISTINCT id) FROM unnest(p_ids) AS t(id)) <> total
     OR EXISTS (SELECT 1 FROM unnest(p_starts) AS t(starts_at) WHERE starts_at IS NULL OR NOT isfinite(starts_at))
     OR EXISTS (
       SELECT 1
       FROM (
         SELECT starts_at - lag(starts_at) OVER (ORDER BY occurrence) AS spacing
         FROM unnest(p_starts) WITH ORDINALITY AS t(starts_at, occurrence)
       ) AS intervals
       WHERE spacing NOT BETWEEN interval '6 days 22 hours' AND interval '7 days 2 hours'
     ) THEN
    RAISE EXCEPTION 'Choose two to twelve weekly occurrences' USING ERRCODE = '22023';
  END IF;

  INSERT INTO public.member_calendar_plans (member_id, id, title, starts_at)
  SELECT member, occurrence.id, activity_title, occurrence.starts_at
  FROM unnest(p_ids, p_starts) AS occurrence(id, starts_at)
  ORDER BY occurrence.id
  ON CONFLICT (member_id, id) DO NOTHING;

  -- Accept an exact retry but leave any existing, edited occurrence intact.
  IF EXISTS (
    SELECT 1
    FROM unnest(p_ids, p_starts) AS occurrence(id, starts_at)
    JOIN public.member_calendar_plans plan ON plan.member_id = member AND plan.id = occurrence.id
    WHERE plan.title IS DISTINCT FROM activity_title
       OR plan.starts_at IS DISTINCT FROM occurrence.starts_at
  ) THEN
    RAISE EXCEPTION 'Calendar occurrence already exists with different details' USING ERRCODE = '23505';
  END IF;
END
$$;

REVOKE ALL ON FUNCTION public.save_member_calendar_series(uuid[], text, timestamptz[])
  FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.save_member_calendar_series(uuid[], text, timestamptz[])
  TO authenticated;

COMMIT;
