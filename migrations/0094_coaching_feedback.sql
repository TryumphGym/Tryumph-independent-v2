BEGIN;
SET LOCAL lock_timeout = '5s';

CREATE TABLE public.coaching_feedback (
  id uuid PRIMARY KEY,
  member_id uuid NOT NULL,
  trainer_id uuid NOT NULL,
  kind text NOT NULL CHECK (kind IN ('feedback', 'goal', 'workout', 'program')),
  body text NOT NULL CHECK (char_length(btrim(body)) BETWEEN 1 AND 1200),
  target_id uuid,
  created_at timestamptz NOT NULL DEFAULT now(),
  FOREIGN KEY (member_id, trainer_id)
    REFERENCES public.coaching_relationships (member_id, trainer_id) ON DELETE CASCADE,
  CHECK ((kind IN ('workout', 'program')) = (target_id IS NOT NULL))
);
CREATE INDEX coaching_feedback_member_inbox
  ON public.coaching_feedback (member_id, created_at DESC, id DESC);
CREATE INDEX coaching_feedback_trainer_rate
  ON public.coaching_feedback (trainer_id, created_at DESC);
ALTER TABLE public.coaching_feedback ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.coaching_feedback FROM PUBLIC, anon, authenticated;

CREATE FUNCTION tryumph_internal.send_coaching_feedback(
  p_id uuid, p_member uuid, p_kind text, p_body text, p_target uuid
) RETURNS uuid LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE
  coach uuid := auth.uid();
  clean_body text := btrim(p_body);
BEGIN
  IF coach IS NULL OR p_member IS NULL OR p_id IS NULL
    OR p_kind IS NULL OR p_kind NOT IN ('feedback', 'goal', 'workout', 'program')
    OR clean_body IS NULL OR char_length(clean_body) NOT BETWEEN 1 AND 1200
    OR (p_kind IN ('workout', 'program')) <> (p_target IS NOT NULL)
  THEN
    RAISE EXCEPTION 'Provide valid coaching feedback';
  END IF;

  PERFORM 1 FROM public.coaching_relationships r
  WHERE r.member_id = p_member AND r.trainer_id = coach AND r.state = 'active'
  FOR SHARE;
  IF NOT FOUND OR NOT public.trainer_is_eligible(coach, false)
    OR NOT public.account_can_act(p_member, false)
    OR EXISTS (
      SELECT 1 FROM public.message_controls c WHERE c.blocked AND (
        (c.user_id = coach AND c.other_id = p_member)
        OR (c.user_id = p_member AND c.other_id = coach)
      )
    )
  THEN
    RAISE EXCEPTION 'Coaching feedback is unavailable for this relationship';
  END IF;

  PERFORM pg_advisory_xact_lock(hashtextextended('coaching-feedback:' || coach::text, 0));
  IF EXISTS (SELECT 1 FROM public.coaching_feedback f WHERE f.id = p_id) THEN
    IF EXISTS (
      SELECT 1 FROM public.coaching_feedback f
      WHERE f.id = p_id AND f.trainer_id = coach AND f.member_id = p_member
        AND f.kind = p_kind AND f.body = clean_body
        AND f.target_id IS NOT DISTINCT FROM p_target
    ) THEN
      RETURN p_id;
    END IF;
    RAISE EXCEPTION 'Provide a new coaching feedback request';
  END IF;

  IF (p_kind = 'workout' AND NOT EXISTS (
      SELECT 1 FROM public.public_workout_catalog v WHERE v.id = p_target
    )) OR (p_kind = 'program' AND NOT EXISTS (
      SELECT 1 FROM public.discoverable_programs p WHERE p.id = p_target
    ))
  THEN
    RAISE EXCEPTION 'Recommend an available workout or program';
  END IF;

  IF (SELECT count(*) FROM public.coaching_feedback f
      WHERE f.trainer_id = coach AND f.created_at > now() - interval '1 minute') >= 10
    OR (SELECT count(*) FROM public.coaching_feedback f
        WHERE f.trainer_id = coach AND f.created_at > now() - interval '1 day') >= 200
  THEN
    RAISE EXCEPTION 'Coaching feedback limit reached';
  END IF;

  INSERT INTO public.coaching_feedback(id, member_id, trainer_id, kind, body, target_id)
  VALUES (p_id, p_member, coach, p_kind, clean_body, p_target);

  IF NOT EXISTS (
    SELECT 1 FROM public.message_controls c
    WHERE c.user_id = p_member AND c.other_id = coach AND c.muted
  ) THEN
    PERFORM public.creator_notify(
      p_member, 'coaching-feedback:' || p_id::text,
      'You have new coaching feedback.', '/account#coaching-feedback'
    );
  END IF;

  RETURN p_id;
END
$$;

CREATE FUNCTION tryumph_internal.coaching_feedback_inbox()
RETURNS TABLE (
  id uuid, trainer_name text, kind text, body text, created_at timestamptz,
  target_id uuid, target_title text
)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = '' AS $$
  SELECT f.id, trainer.name, f.kind, f.body, f.created_at,
    CASE WHEN v.id IS NOT NULL OR p.id IS NOT NULL THEN f.target_id END,
    coalesce(v.title, p.title)
  FROM (
    SELECT recent.* FROM public.coaching_feedback recent
    WHERE recent.member_id = (SELECT auth.uid())
    ORDER BY recent.created_at DESC, recent.id DESC
    LIMIT 50
  ) f
  JOIN public.profiles trainer ON trainer.id = f.trainer_id
  LEFT JOIN public.public_workout_catalog v ON f.kind = 'workout' AND v.id = f.target_id
  LEFT JOIN public.discoverable_programs p ON f.kind = 'program' AND p.id = f.target_id
  ORDER BY f.created_at DESC, f.id DESC
$$;

CREATE FUNCTION public.send_coaching_feedback(
  p_id uuid, p_member uuid, p_kind text, p_body text, p_target uuid DEFAULT NULL
) RETURNS uuid LANGUAGE sql SECURITY INVOKER SET search_path = '' AS $$
  SELECT tryumph_internal.send_coaching_feedback(p_id, p_member, p_kind, p_body, p_target)
$$;

CREATE FUNCTION public.coaching_feedback_inbox()
RETURNS TABLE (
  id uuid, trainer_name text, kind text, body text, created_at timestamptz,
  target_id uuid, target_title text
)
LANGUAGE sql STABLE SECURITY INVOKER SET search_path = '' AS $$
  SELECT * FROM tryumph_internal.coaching_feedback_inbox()
$$;

REVOKE ALL ON FUNCTION
  tryumph_internal.send_coaching_feedback(uuid, uuid, text, text, uuid),
  tryumph_internal.coaching_feedback_inbox(),
  public.send_coaching_feedback(uuid, uuid, text, text, uuid),
  public.coaching_feedback_inbox()
  FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION
  tryumph_internal.send_coaching_feedback(uuid, uuid, text, text, uuid),
  tryumph_internal.coaching_feedback_inbox(),
  public.send_coaching_feedback(uuid, uuid, text, text, uuid),
  public.coaching_feedback_inbox()
  TO authenticated;

INSERT INTO public.launch_schema_versions(version) VALUES ('0094_coaching_feedback');
COMMIT;
