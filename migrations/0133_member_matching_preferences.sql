BEGIN;
-- Owner-only voluntary preferences. No public projection or candidate search.
CREATE TABLE public.member_matching_preferences (
  user_id uuid PRIMARY KEY REFERENCES auth.users(id) ON DELETE CASCADE,
  preferences jsonb NOT NULL CHECK (jsonb_typeof(preferences) = 'object')
);
ALTER TABLE public.member_matching_preferences ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.member_matching_preferences FROM PUBLIC, anon, authenticated;

CREATE FUNCTION public.save_member_matching_preferences(p_owner uuid,p_preferences jsonb)
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE
  actor uuid := auth.uid();
  item record;
  cleaned jsonb := '{}'::jsonb;
BEGIN
  IF actor IS NULL OR actor IS DISTINCT FROM p_owner OR NOT public.account_can_act(actor, false)
    OR NOT EXISTS (SELECT 1 FROM public.profiles WHERE id = actor AND role = 'member')
  THEN RAISE EXCEPTION 'Member account required' USING ERRCODE = '42501'; END IF;
  IF p_preferences IS NULL OR jsonb_typeof(p_preferences) <> 'object'
    OR octet_length(p_preferences::text) > 4096
  THEN RAISE EXCEPTION 'Invalid preferences' USING ERRCODE = '22023'; END IF;
  FOR item IN SELECT key, value FROM jsonb_each(p_preferences) LOOP
    IF item.key NOT IN ('gender','age_range','fitness_goals','lifestyle','availability','fitness_ability','fitness_interests')
      OR jsonb_typeof(item.value) <> 'string'
      OR char_length(item.value #>> '{}') > 160
    THEN RAISE EXCEPTION 'Invalid preference' USING ERRCODE = '22023'; END IF;
    IF btrim(item.value #>> '{}') <> '' THEN
      cleaned := cleaned || jsonb_build_object(item.key, btrim(item.value #>> '{}'));
    END IF;
  END LOOP;
  IF cleaned = '{}'::jsonb THEN
    DELETE FROM public.member_matching_preferences WHERE user_id = actor;
  ELSE
    INSERT INTO public.member_matching_preferences(user_id, preferences)
    VALUES (actor, cleaned)
    ON CONFLICT (user_id) DO UPDATE SET preferences = EXCLUDED.preferences;
  END IF;
END;
$$;

CREATE FUNCTION public.read_member_matching_preferences(p_owner uuid)
RETURNS jsonb LANGUAGE sql STABLE SECURITY DEFINER SET search_path = '' AS $$
  SELECT preferences FROM public.member_matching_preferences
  WHERE user_id = p_owner AND p_owner = auth.uid() AND public.account_can_act(auth.uid(), false)
    AND EXISTS (SELECT 1 FROM public.profiles WHERE id = auth.uid() AND role = 'member');
$$;
REVOKE ALL ON FUNCTION public.save_member_matching_preferences(uuid,jsonb), public.read_member_matching_preferences(uuid) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.save_member_matching_preferences(uuid,jsonb), public.read_member_matching_preferences(uuid) TO authenticated;
COMMIT;
