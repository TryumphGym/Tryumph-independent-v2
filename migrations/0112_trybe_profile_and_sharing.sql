BEGIN;

CREATE TABLE public.trybe_profiles (
  trybe_id text PRIMARY KEY REFERENCES public.trybes(id) ON DELETE CASCADE,
  rules text NOT NULL DEFAULT '' CHECK (length(rules) <= 4000),
  cover text NOT NULL DEFAULT '' CHECK (cover IN ('', 'family', 'yoga', 'cardio', 'strength'))
);
ALTER TABLE public.trybe_profiles ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.trybe_profiles FROM PUBLIC, anon, authenticated;

CREATE FUNCTION public.read_trybe_profile(p_trybe text)
RETURNS TABLE(rules text, cover text, can_share boolean)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public, pg_temp AS $$
  SELECT COALESCE(p.rules, ''), COALESCE(p.cover, ''),
    t.admission_mode IN ('public', 'approval') AND can_see_trybe(t.id)
  FROM trybes t LEFT JOIN trybe_profiles p ON p.trybe_id = t.id
  WHERE t.id = p_trybe AND t.kind = 'member'
    AND (t.admission_mode = 'public' OR can_see_trybe(t.id));
$$;

CREATE FUNCTION public.save_trybe_profile(p_trybe text, p_rules text, p_cover text)
RETURNS void
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_temp AS $$
DECLARE actor uuid := auth.uid();
BEGIN
  IF actor IS NULL OR NOT account_can_act(actor, false) THEN
    RAISE EXCEPTION 'Trybe settings are unavailable';
  END IF;
  PERFORM 1 FROM trybes
    WHERE id = p_trybe AND kind = 'member' AND owner_id = actor FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'Trybe settings are unavailable'; END IF;
  INSERT INTO trybe_profiles (trybe_id, rules, cover)
    VALUES (p_trybe, trim(COALESCE(p_rules, '')), COALESCE(p_cover, ''))
    ON CONFLICT (trybe_id) DO UPDATE SET rules = EXCLUDED.rules, cover = EXCLUDED.cover;
END;
$$;

CREATE FUNCTION public.share_trybe_message(p_trybe text, p_recipient uuid)
RETURNS void
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_temp AS $$
DECLARE actor uuid := auth.uid();
BEGIN
  IF actor IS NULL OR NOT can_send_message(actor, p_recipient) OR NOT EXISTS (
    SELECT 1 FROM friendships WHERE user_id = actor AND friend_id = p_recipient
  ) THEN RAISE EXCEPTION 'Messaging unavailable'; END IF;
  PERFORM 1 FROM trybes
    WHERE id = p_trybe AND id ~ '^[A-Za-z0-9_-]{1,150}$' AND kind = 'member'
      AND admission_mode IN ('public', 'approval') AND can_see_trybe(id) FOR SHARE;
  IF NOT FOUND THEN RAISE EXCEPTION 'This Trybe cannot be shared in messages'; END IF;
  -- Only the reference is shared. Reading the destination still uses its normal authorization.
  INSERT INTO messages (sender_id, recipient_id, sender_name, text)
    VALUES (actor, p_recipient, '', '/trybes?t=' || p_trybe);
END;
$$;

REVOKE ALL ON FUNCTION public.read_trybe_profile(text), public.save_trybe_profile(text, text, text),
  public.share_trybe_message(text, uuid) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.read_trybe_profile(text) TO anon, authenticated;
GRANT EXECUTE ON FUNCTION public.save_trybe_profile(text, text, text),
  public.share_trybe_message(text, uuid) TO authenticated;

COMMIT;
