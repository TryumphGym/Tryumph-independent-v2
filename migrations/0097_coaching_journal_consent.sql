BEGIN;
SET LOCAL lock_timeout = '5s';

ALTER TABLE public.coaching_relationships
  ADD COLUMN journal_scopes text[] NOT NULL DEFAULT '{}',
  ADD CONSTRAINT coaching_journal_scopes_valid CHECK (
    journal_scopes <@ ARRAY['weight','body_measurement','strength','endurance']
    AND array_position(journal_scopes, NULL) IS NULL
    AND cardinality(journal_scopes) <= 4
    AND (state = 'active' OR cardinality(journal_scopes) = 0)
  );

ALTER TABLE public.coaching_progress_access_log
  DROP CONSTRAINT coaching_progress_access_log_scope_check,
  ADD CONSTRAINT coaching_progress_access_log_scope_check CHECK (
    scope IN ('goal', 'workout_history', 'weight', 'body_measurement', 'strength', 'endurance')
  );

CREATE FUNCTION tryumph_internal.list_coaching_permissions()
RETURNS TABLE (
  other_id uuid, other_name text, state text, shared_scopes text[]
)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = '' AS $$
  SELECT p.id, p.name, r.state,
    CASE WHEN r.trainer_id = auth.uid() AND (
      NOT public.trainer_is_eligible(r.trainer_id, false)
      OR NOT public.account_can_act(r.member_id, false)
      OR EXISTS (
        SELECT 1 FROM public.message_controls c WHERE c.blocked AND (
          (c.user_id = r.member_id AND c.other_id = r.trainer_id)
          OR (c.user_id = r.trainer_id AND c.other_id = r.member_id)
        )
      )
    ) THEN '{}'::text[]
    ELSE array_remove(ARRAY[
      CASE WHEN r.share_goal THEN 'goal' END,
      CASE WHEN r.share_workout_history THEN 'workout_history' END
    ] || r.journal_scopes, NULL)
    END
  FROM public.coaching_relationships r
  JOIN public.profiles p ON p.id = CASE WHEN r.member_id = auth.uid()
    THEN r.trainer_id ELSE r.member_id END
  WHERE r.state <> 'ended' AND (r.member_id = auth.uid() OR r.trainer_id = auth.uid())
  ORDER BY r.updated_at DESC, p.id
$$;

CREATE FUNCTION public.list_coaching_permissions()
RETURNS TABLE (
  other_id uuid, other_name text, state text, shared_scopes text[]
)
LANGUAGE sql STABLE SECURITY INVOKER SET search_path = '' AS $$
  SELECT * FROM tryumph_internal.list_coaching_permissions()
$$;

REVOKE ALL ON FUNCTION tryumph_internal.list_coaching_permissions(),
  public.list_coaching_permissions() FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION tryumph_internal.list_coaching_permissions(),
  public.list_coaching_permissions() TO authenticated;

CREATE OR REPLACE FUNCTION public.set_coaching_progress_permission(
  p_trainer uuid, p_scope text, p_enabled boolean
) RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE member uuid := auth.uid();
BEGIN
  IF member IS NULL OR p_scope IS NULL OR p_scope NOT IN (
    'goal', 'workout_history', 'weight', 'body_measurement', 'strength', 'endurance'
  ) OR p_enabled IS NULL OR (p_enabled AND NOT public.account_can_act(member, false)) THEN
    RAISE EXCEPTION 'A valid coaching permission is required';
  END IF;
  IF p_enabled AND (
    NOT public.trainer_is_eligible(p_trainer, false)
    OR EXISTS (
      SELECT 1 FROM public.message_controls
      WHERE blocked AND (
        (user_id = member AND other_id = p_trainer)
        OR (user_id = p_trainer AND other_id = member)
      )
    )
  ) THEN
    RAISE EXCEPTION 'Coaching relationship unavailable';
  END IF;

  UPDATE public.coaching_relationships SET
    share_goal = CASE WHEN p_scope = 'goal' THEN p_enabled ELSE share_goal END,
    share_workout_history = CASE WHEN p_scope = 'workout_history'
      THEN p_enabled ELSE share_workout_history END,
    journal_scopes = CASE
      WHEN p_scope IN ('goal', 'workout_history') THEN journal_scopes
      WHEN NOT p_enabled THEN array_remove(journal_scopes, p_scope)
      WHEN p_scope = ANY(journal_scopes) THEN journal_scopes
      ELSE array_append(journal_scopes, p_scope)
    END,
    updated_at = now()
  WHERE member_id = member AND trainer_id = p_trainer AND state = 'active';
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Active coaching relationship required';
  END IF;
END
$$;

CREATE OR REPLACE FUNCTION public.end_coaching_relationship(p_other uuid)
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE participant uuid := auth.uid();
BEGIN
  IF participant IS NULL OR p_other IS NULL THEN
    RAISE EXCEPTION 'Coaching participant required';
  END IF;
  UPDATE public.coaching_relationships SET state = 'ended', share_goal = false,
    share_workout_history = false, journal_scopes = '{}', updated_at = now()
  WHERE state <> 'ended' AND (
    (member_id = participant AND trainer_id = p_other)
    OR (trainer_id = participant AND member_id = p_other)
  );
END
$$;

CREATE OR REPLACE FUNCTION public.read_coaching_progress(p_member uuid, p_scope text)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE coach uuid := auth.uid();
DECLARE result jsonb;
BEGIN
  IF coach IS NULL OR p_scope IS NULL OR p_scope NOT IN (
    'goal', 'workout_history', 'weight', 'body_measurement', 'strength', 'endurance'
  ) OR NOT public.trainer_is_eligible(coach, false)
    OR NOT public.account_can_act(p_member, false)
    OR EXISTS (
      SELECT 1 FROM public.message_controls
      WHERE blocked AND (
        (user_id = coach AND other_id = p_member)
        OR (user_id = p_member AND other_id = coach)
      )
    ) THEN
    RAISE EXCEPTION 'Coaching progress access denied';
  END IF;

  PERFORM 1 FROM public.coaching_relationships
  WHERE member_id = p_member AND trainer_id = coach AND state = 'active'
    AND CASE p_scope
      WHEN 'goal' THEN share_goal
      WHEN 'workout_history' THEN share_workout_history
      ELSE p_scope = ANY(journal_scopes)
    END
  FOR SHARE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Coaching progress access denied';
  END IF;

  IF p_scope = 'goal' THEN
    SELECT jsonb_build_object('goal', goal) INTO result FROM public.member_personal_goals
    WHERE user_id = p_member;
    result := coalesce(result, jsonb_build_object('goal', NULL));
  ELSIF p_scope = 'workout_history' THEN
    SELECT jsonb_build_object('workouts', coalesce(jsonb_agg(
        jsonb_build_object('title', entry.title, 'logged_at', entry.logged_at)
        ORDER BY entry.logged_at DESC, entry.id DESC
      ), '[]'::jsonb))
    INTO result
    FROM (
      SELECT id, title, logged_at FROM public.member_workout_log
      WHERE user_id = p_member ORDER BY logged_at DESC, id DESC LIMIT 100
    ) entry;
  ELSE
    SELECT jsonb_build_object('entries', coalesce(jsonb_agg(
      jsonb_build_object(
        'measured_on', entry.measured_on, 'label', entry.label,
        'value', entry.value, 'repetitions', entry.repetitions, 'minutes', entry.minutes
      ) ORDER BY entry.measured_on DESC, entry.created_at DESC, entry.id DESC
    ), '[]'::jsonb))
    INTO result
    FROM (
      SELECT id, measured_on, created_at, label, value, repetitions, minutes
      FROM public.member_progress_entries
      WHERE user_id = p_member AND metric = p_scope
      ORDER BY measured_on DESC, created_at DESC, id DESC LIMIT 100
    ) entry;
  END IF;

  INSERT INTO public.coaching_progress_access_log (member_id, trainer_id, scope)
  VALUES (p_member, coach, p_scope);
  RETURN result;
END
$$;

INSERT INTO public.launch_schema_versions(version) VALUES ('0097_coaching_journal_consent');
COMMIT;
