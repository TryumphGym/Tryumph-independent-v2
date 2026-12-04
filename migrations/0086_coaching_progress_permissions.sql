BEGIN;

CREATE TABLE public.coaching_relationships (
  member_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  trainer_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  state text NOT NULL CHECK (state IN ('pending', 'active', 'ended')),
  share_goal boolean NOT NULL DEFAULT false,
  share_workout_history boolean NOT NULL DEFAULT false,
  updated_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (member_id, trainer_id),
  CHECK (member_id <> trainer_id),
  CHECK (state = 'active' OR (NOT share_goal AND NOT share_workout_history))
);
CREATE INDEX coaching_relationships_by_trainer
  ON public.coaching_relationships (trainer_id, updated_at DESC);

CREATE TABLE public.coaching_progress_access_log (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  member_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  trainer_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  scope text NOT NULL CHECK (scope IN ('goal', 'workout_history')),
  accessed_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX coaching_progress_access_log_for_member
  ON public.coaching_progress_access_log (member_id, accessed_at DESC);

ALTER TABLE public.coaching_relationships ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.coaching_progress_access_log ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.coaching_relationships, public.coaching_progress_access_log
  FROM PUBLIC, anon, authenticated;
GRANT SELECT ON public.coaching_relationships, public.coaching_progress_access_log TO authenticated;

CREATE POLICY coaching_relationship_participants
  ON public.coaching_relationships FOR SELECT TO authenticated
  USING (member_id = (SELECT auth.uid()) OR trainer_id = (SELECT auth.uid()));
CREATE POLICY coaching_access_log_member
  ON public.coaching_progress_access_log FOR SELECT TO authenticated
  USING (member_id = (SELECT auth.uid()));

CREATE FUNCTION public.list_coaching_relationships()
RETURNS TABLE (
  other_id uuid, other_name text, state text, share_goal boolean,
  share_workout_history boolean
)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public, pg_temp AS $$
  SELECT p.id, p.name, r.state, r.share_goal, r.share_workout_history
  FROM coaching_relationships r
  JOIN profiles p ON p.id = CASE WHEN r.member_id = auth.uid()
    THEN r.trainer_id ELSE r.member_id END
  WHERE r.state <> 'ended' AND (r.member_id = auth.uid() OR r.trainer_id = auth.uid())
  ORDER BY r.updated_at DESC, p.id
$$;

CREATE FUNCTION public.request_coaching_relationship(p_trainer uuid)
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_temp AS $$
DECLARE requester uuid := auth.uid();
BEGIN
  IF requester IS NULL OR requester = p_trainer
     OR NOT EXISTS (SELECT 1 FROM profiles WHERE id = requester AND role = 'member')
     OR NOT account_can_act(requester, false)
     OR NOT trainer_is_eligible(p_trainer, false)
     OR EXISTS (
       SELECT 1 FROM message_controls
       WHERE blocked AND (
         (user_id = requester AND other_id = p_trainer)
         OR (user_id = p_trainer AND other_id = requester)
       )
     ) THEN
    RAISE EXCEPTION 'Coaching relationship unavailable';
  END IF;
  INSERT INTO coaching_relationships (member_id, trainer_id, state)
  VALUES (requester, p_trainer, 'pending')
  ON CONFLICT (member_id, trainer_id) DO UPDATE
  SET state = 'pending', updated_at = now()
  WHERE coaching_relationships.state = 'ended';
END
$$;

CREATE FUNCTION public.accept_coaching_relationship(p_member uuid)
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_temp AS $$
DECLARE coach uuid := auth.uid();
BEGIN
  IF coach IS NULL OR NOT trainer_is_eligible(coach, false)
     OR NOT account_can_act(p_member, false)
     OR EXISTS (
       SELECT 1 FROM message_controls
       WHERE blocked AND (
         (user_id = coach AND other_id = p_member)
         OR (user_id = p_member AND other_id = coach)
       )
     ) THEN
    RAISE EXCEPTION 'Coaching relationship unavailable';
  END IF;
  UPDATE coaching_relationships SET state = 'active', updated_at = now()
  WHERE member_id = p_member AND trainer_id = coach AND state = 'pending';
  IF NOT FOUND AND NOT EXISTS (
    SELECT 1 FROM coaching_relationships
    WHERE member_id = p_member AND trainer_id = coach AND state = 'active'
  ) THEN
    RAISE EXCEPTION 'Pending coaching request required';
  END IF;
END
$$;

CREATE FUNCTION public.set_coaching_progress_permission(
  p_trainer uuid, p_scope text, p_enabled boolean
) RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_temp AS $$
DECLARE member uuid := auth.uid();
BEGIN
  IF member IS NULL OR p_scope IS NULL OR p_scope NOT IN ('goal', 'workout_history')
     OR p_enabled IS NULL OR (p_enabled AND NOT account_can_act(member, false)) THEN
    RAISE EXCEPTION 'A valid coaching permission is required';
  END IF;
  IF p_enabled AND (
    NOT trainer_is_eligible(p_trainer, false)
    OR EXISTS (
      SELECT 1 FROM message_controls
      WHERE blocked AND (
        (user_id = member AND other_id = p_trainer)
        OR (user_id = p_trainer AND other_id = member)
      )
    )
  ) THEN
    RAISE EXCEPTION 'Coaching relationship unavailable';
  END IF;
  UPDATE coaching_relationships SET
    share_goal = CASE WHEN p_scope = 'goal' THEN p_enabled ELSE share_goal END,
    share_workout_history = CASE
      WHEN p_scope = 'workout_history' THEN p_enabled ELSE share_workout_history
    END,
    updated_at = now()
  WHERE member_id = member AND trainer_id = p_trainer AND state = 'active';
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Active coaching relationship required';
  END IF;
END
$$;

CREATE FUNCTION public.end_coaching_relationship(p_other uuid)
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_temp AS $$
DECLARE participant uuid := auth.uid();
BEGIN
  IF participant IS NULL OR p_other IS NULL THEN
    RAISE EXCEPTION 'Coaching participant required';
  END IF;
  UPDATE coaching_relationships SET state = 'ended', share_goal = false,
    share_workout_history = false, updated_at = now()
  WHERE state <> 'ended' AND (
    (member_id = participant AND trainer_id = p_other)
    OR (trainer_id = participant AND member_id = p_other)
  );
END
$$;

CREATE FUNCTION public.read_coaching_progress(p_member uuid, p_scope text)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_temp AS $$
DECLARE coach uuid := auth.uid();
DECLARE result jsonb;
BEGIN
  IF coach IS NULL OR p_scope IS NULL OR p_scope NOT IN ('goal', 'workout_history')
     OR NOT trainer_is_eligible(coach, false)
     OR NOT account_can_act(p_member, false)
     OR EXISTS (
       SELECT 1 FROM message_controls
       WHERE blocked AND (
         (user_id = coach AND other_id = p_member)
         OR (user_id = p_member AND other_id = coach)
       )
     ) THEN
    RAISE EXCEPTION 'Coaching progress access denied';
  END IF;
  PERFORM 1 FROM coaching_relationships
  WHERE member_id = p_member AND trainer_id = coach AND state = 'active'
    AND ((p_scope = 'goal' AND share_goal) OR (p_scope = 'workout_history' AND share_workout_history))
  FOR SHARE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Coaching progress access denied';
  END IF;

  IF p_scope = 'goal' THEN
    SELECT jsonb_build_object('goal', goal) INTO result FROM member_personal_goals
    WHERE user_id = p_member;
    result := coalesce(result, jsonb_build_object('goal', NULL));
  ELSE
    SELECT jsonb_build_object('workouts', coalesce(jsonb_agg(
        jsonb_build_object('title', entry.title, 'logged_at', entry.logged_at)
        ORDER BY entry.logged_at DESC, entry.id DESC
      ), '[]'::jsonb))
    INTO result
    FROM (
      SELECT id, title, logged_at FROM member_workout_log
      WHERE user_id = p_member ORDER BY logged_at DESC, id DESC LIMIT 100
    ) entry;
  END IF;
  INSERT INTO coaching_progress_access_log (member_id, trainer_id, scope)
  VALUES (p_member, coach, p_scope);
  RETURN result;
END
$$;

REVOKE ALL ON FUNCTION public.request_coaching_relationship(uuid),
  public.accept_coaching_relationship(uuid), public.end_coaching_relationship(uuid),
  public.set_coaching_progress_permission(uuid, text, boolean),
  public.read_coaching_progress(uuid, text), public.list_coaching_relationships()
  FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.request_coaching_relationship(uuid),
  public.accept_coaching_relationship(uuid), public.end_coaching_relationship(uuid),
  public.set_coaching_progress_permission(uuid, text, boolean),
  public.read_coaching_progress(uuid, text), public.list_coaching_relationships()
  TO authenticated;

INSERT INTO public.launch_schema_versions(version) VALUES ('0086_coaching_progress_permissions');
COMMIT;
