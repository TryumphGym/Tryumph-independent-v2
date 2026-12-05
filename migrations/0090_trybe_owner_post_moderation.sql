BEGIN;

CREATE TABLE public.trybe_owner_post_holds (
  post_id uuid PRIMARY KEY REFERENCES public.posts(id) ON DELETE CASCADE,
  actor_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  hidden_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX trybe_owner_post_holds_recent
  ON public.trybe_owner_post_holds (actor_id, hidden_at DESC);
CREATE INDEX moderation_author_removed_posts
  ON public.moderation_actions (target_id)
  WHERE target_type = 'post' AND action = 'author_removed';
ALTER TABLE public.trybe_owner_post_holds ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.trybe_owner_post_holds FROM PUBLIC, anon, authenticated, service_role;

CREATE FUNCTION public.owns_trybe_moderation(p_trybe text) RETURNS boolean
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public, pg_temp AS $$
  SELECT auth.uid() IS NOT NULL AND account_can_act(auth.uid(), true) AND (
    (p_trybe = 'coach-' || auth.uid()::text AND EXISTS (
      SELECT 1 FROM profiles WHERE id = auth.uid() AND role = 'trainer'
    ))
    OR EXISTS (SELECT 1 FROM trybes WHERE id = p_trybe AND kind = 'member'
      AND owner_id = auth.uid())
  )
$$;

CREATE OR REPLACE FUNCTION public.moderate_trybe_post(p_post_id uuid, p_action text, p_value boolean)
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_temp AS $$
DECLARE actor uuid := auth.uid();
        target posts%ROWTYPE;
        is_admin boolean := COALESCE(has_role(actor, 'admin'), false);
        owner_hold uuid;
BEGIN
  IF actor IS NULL OR p_value IS NULL OR p_action IS NULL OR p_action NOT IN ('pin', 'hide')
  THEN RAISE EXCEPTION 'Unknown moderation action'; END IF;

  SELECT * INTO target FROM posts WHERE id = p_post_id FOR UPDATE;
  IF target.id IS NULL THEN RAISE EXCEPTION 'Only leader or admin may moderate this post'; END IF;
  PERFORM pg_advisory_xact_lock(hashtextextended('trybe-admission-mode:' || target.trybe, 0));
  IF NOT COALESCE((is_admin OR (
    owns_trybe_moderation(target.trybe) AND NOT target.official AND
    (target.audience <> 'subscribers' OR target.author_id = actor OR
      creator_membership_benefit(actor, target.author_id, 'trybePosts'))
  )), false) THEN RAISE EXCEPTION 'Only leader or admin may moderate this post'; END IF;

  IF EXISTS (SELECT 1 FROM moderation_actions WHERE target_type = 'post'
      AND target_id = p_post_id::text AND action = 'author_removed')
  THEN RAISE EXCEPTION 'The author removed this post'; END IF;

  IF p_action = 'pin' THEN
    IF target.is_hidden AND p_value THEN RAISE EXCEPTION 'Restore this post before pinning it'; END IF;
    IF p_value AND NOT is_admin AND NOT post_photos_ready(p_post_id)
    THEN RAISE EXCEPTION 'This post is awaiting media review'; END IF;
    IF target.is_pinned = p_value THEN RETURN; END IF;
    UPDATE posts SET is_pinned = p_value WHERE id = p_post_id;
  ELSE
    SELECT actor_id INTO owner_hold FROM trybe_owner_post_holds WHERE post_id = p_post_id;
    IF is_admin THEN
      IF target.is_hidden = p_value AND owner_hold IS NULL THEN RETURN; END IF;
      DELETE FROM trybe_owner_post_holds WHERE post_id = p_post_id;
    ELSIF p_value THEN
      IF target.is_hidden THEN
        IF owner_hold = actor THEN RETURN; END IF;
        RAISE EXCEPTION 'This hidden post requires administrator review';
      END IF;
      IF NOT post_photos_ready(p_post_id)
      THEN RAISE EXCEPTION 'This post is awaiting media review'; END IF;
      INSERT INTO trybe_owner_post_holds (post_id, actor_id) VALUES (p_post_id, actor);
    ELSE
      IF NOT target.is_hidden THEN RETURN; END IF;
      IF owner_hold IS DISTINCT FROM actor
      THEN RAISE EXCEPTION 'This hidden post requires administrator review'; END IF;
      DELETE FROM trybe_owner_post_holds WHERE post_id = p_post_id;
    END IF;
    UPDATE posts SET is_hidden = p_value WHERE id = p_post_id;
  END IF;

  INSERT INTO moderation_actions (actor_id, target_type, target_id, action)
    VALUES (actor, 'post', p_post_id::text, p_action || ':' || p_value::text);
END
$$;

CREATE FUNCTION public.list_my_hidden_trybe_posts(p_trybe text)
RETURNS TABLE(id uuid, author_name text, hidden_at timestamptz)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public, pg_temp AS $$
  SELECT p.id, p.author_name, h.hidden_at
  FROM trybe_owner_post_holds h JOIN posts p ON p.id = h.post_id
  WHERE h.actor_id = auth.uid() AND p.trybe = p_trybe AND p.is_hidden
    AND owns_trybe_moderation(p_trybe) AND NOT p.official
    AND (p.audience <> 'subscribers' OR p.author_id = auth.uid()
      OR creator_membership_benefit(auth.uid(), p.author_id, 'trybePosts'))
    AND NOT EXISTS (SELECT 1 FROM moderation_actions entry
      WHERE target_type = 'post' AND target_id = p.id::text AND action = 'author_removed')
  ORDER BY h.hidden_at DESC, p.id LIMIT 50
$$;

REVOKE ALL ON FUNCTION public.owns_trybe_moderation(text),
  public.moderate_trybe_post(uuid, text, boolean), public.list_my_hidden_trybe_posts(text)
  FROM PUBLIC, anon, authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.moderate_trybe_post(uuid, text, boolean),
  public.list_my_hidden_trybe_posts(text) TO authenticated;

INSERT INTO public.launch_schema_versions(version) VALUES ('0090_trybe_owner_post_moderation');
COMMIT;
