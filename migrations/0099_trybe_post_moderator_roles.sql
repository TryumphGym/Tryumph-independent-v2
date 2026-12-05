BEGIN;

CREATE TABLE public.trybe_post_moderators (
  trybe_id text NOT NULL REFERENCES public.trybes(id) ON DELETE CASCADE,
  user_id uuid NOT NULL,
  granted_by uuid REFERENCES auth.users(id) ON DELETE SET NULL,
  granted_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (trybe_id, user_id),
  FOREIGN KEY (user_id, trybe_id) REFERENCES public.trybe_memberships(user_id, trybe_id) ON DELETE CASCADE
);
CREATE INDEX trybe_post_moderators_user ON public.trybe_post_moderators (user_id, trybe_id);
ALTER TABLE public.trybe_post_moderators ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.trybe_post_moderators FROM PUBLIC, anon, authenticated, service_role;

ALTER TABLE public.trybe_owner_post_holds ADD COLUMN delegated boolean NOT NULL DEFAULT false;

CREATE FUNCTION public.is_trybe_post_moderator(p_trybe text) RETURNS boolean
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public, pg_temp AS $$
  SELECT auth.uid() IS NOT NULL AND account_can_act(auth.uid(), true)
    AND EXISTS (SELECT 1
      FROM trybe_post_moderators m
      JOIN trybes t ON t.id = m.trybe_id AND t.owner_id = m.granted_by AND t.kind = 'member'
      WHERE m.trybe_id = p_trybe AND m.user_id = auth.uid())
$$;

CREATE FUNCTION public.my_moderated_trybes() RETURNS TABLE(id text)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public, pg_temp AS $$
  SELECT m.trybe_id FROM trybe_post_moderators m
  WHERE m.user_id = auth.uid() AND is_trybe_post_moderator(m.trybe_id)
  ORDER BY m.trybe_id
$$;

CREATE FUNCTION public.set_trybe_post_moderator(p_trybe text, p_member uuid, p_enabled boolean)
RETURNS boolean LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_temp AS $$
DECLARE actor uuid := auth.uid();
BEGIN
  IF actor IS NULL OR p_trybe IS NULL OR p_member IS NULL OR p_member = actor OR p_enabled IS NULL
  THEN RAISE EXCEPTION 'Trybe moderator assignment unavailable'; END IF;
  PERFORM pg_advisory_xact_lock(hashtextextended('trybe-admission-mode:' || p_trybe, 0));
  IF NOT COALESCE(owns_trybe_member_roster(p_trybe), false)
  THEN RAISE EXCEPTION 'Only this Trybe owner can manage moderator roles'; END IF;

  IF p_enabled THEN
    IF NOT account_can_act(p_member, true) OR NOT EXISTS (
      SELECT 1 FROM trybe_memberships WHERE trybe_id = p_trybe AND user_id = p_member
    ) THEN RAISE EXCEPTION 'A current, eligible Trybe member is required'; END IF;
    INSERT INTO trybe_post_moderators (trybe_id, user_id, granted_by)
      VALUES (p_trybe, p_member, actor) ON CONFLICT DO NOTHING;
  ELSE
    DELETE FROM trybe_post_moderators WHERE trybe_id = p_trybe AND user_id = p_member;
  END IF;

  IF FOUND THEN
    INSERT INTO moderation_actions (actor_id, target_type, target_id, action, note)
      VALUES (actor, 'trybe_member', p_member::text,
        CASE WHEN p_enabled THEN 'post_moderator_granted' ELSE 'post_moderator_revoked' END, p_trybe);
  END IF;
  RETURN p_enabled;
END
$$;

CREATE FUNCTION public.clear_transferred_trybe_moderators() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_temp AS $$
BEGIN
  PERFORM pg_advisory_xact_lock(hashtextextended('trybe-admission-mode:' || NEW.id, 0));
  DELETE FROM trybe_post_moderators WHERE trybe_id = NEW.id;
  RETURN NEW;
END
$$;
CREATE TRIGGER trybe_moderators_end_on_transfer AFTER UPDATE OF owner_id, kind
  ON public.trybes FOR EACH ROW
  WHEN ((OLD.owner_id, OLD.kind) IS DISTINCT FROM (NEW.owner_id, NEW.kind))
  EXECUTE FUNCTION public.clear_transferred_trybe_moderators();

-- Keep the existing roster response fields and add the public-in-this-roster role badge.
DROP FUNCTION public.list_my_trybe_member_roster(text, uuid);
CREATE FUNCTION public.list_my_trybe_member_roster(p_trybe text, p_after uuid DEFAULT NULL)
RETURNS TABLE(user_id uuid, display_name text, changed_at timestamptz, removed boolean, post_moderator boolean)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public, pg_temp AS $$
  SELECT r.user_id, p.name, r.changed_at, r.removed, NOT r.removed AND EXISTS (
    SELECT 1 FROM trybe_post_moderators m WHERE m.trybe_id = p_trybe AND m.user_id = r.user_id
  )
  FROM (
    SELECT m.user_id, m.joined_at AS changed_at, false AS removed
    FROM trybe_memberships m WHERE m.trybe_id = p_trybe
    UNION ALL
    SELECT h.user_id, h.removed_at AS changed_at, true AS removed
    FROM trybe_member_removals h WHERE h.trybe_id = p_trybe AND h.rejoin_allowed_at IS NULL
  ) r JOIN profiles p ON p.id = r.user_id
  WHERE owns_trybe_member_roster(p_trybe) AND r.user_id <> auth.uid()
    AND (p_after IS NULL OR r.user_id > p_after)
  ORDER BY r.user_id LIMIT 51
$$;

CREATE OR REPLACE FUNCTION public.moderate_trybe_post(p_post_id uuid, p_action text, p_value boolean)
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_temp AS $$
DECLARE actor uuid := auth.uid();
        target posts%ROWTYPE;
        is_admin boolean := COALESCE(has_role(actor, 'admin'), false);
        owner_hold uuid;
        hold_is_delegated boolean;
        is_delegated boolean;
BEGIN
  IF actor IS NULL OR p_value IS NULL OR p_action IS NULL OR p_action NOT IN ('pin', 'hide')
  THEN RAISE EXCEPTION 'Unknown moderation action'; END IF;

  SELECT * INTO target FROM posts WHERE id = p_post_id FOR UPDATE;
  IF target.id IS NULL THEN RAISE EXCEPTION 'Only leader or admin may moderate this post'; END IF;
  PERFORM pg_advisory_xact_lock(hashtextextended('trybe-admission-mode:' || target.trybe, 0));
  is_delegated := is_trybe_post_moderator(target.trybe);
  IF NOT COALESCE((is_admin OR (
    (owns_trybe_moderation(target.trybe) OR is_delegated) AND NOT target.official AND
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
    SELECT actor_id, delegated INTO owner_hold, hold_is_delegated FROM trybe_owner_post_holds WHERE post_id = p_post_id;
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
      INSERT INTO trybe_owner_post_holds (post_id, actor_id, delegated)
        VALUES (p_post_id, actor, is_delegated);
    ELSE
      IF NOT target.is_hidden THEN RETURN; END IF;
      IF owner_hold IS DISTINCT FROM actor
        AND NOT (COALESCE(hold_is_delegated, false) AND owns_trybe_member_roster(target.trybe))
      THEN RAISE EXCEPTION 'This hidden post requires administrator review'; END IF;
      DELETE FROM trybe_owner_post_holds WHERE post_id = p_post_id;
    END IF;
    UPDATE posts SET is_hidden = p_value WHERE id = p_post_id;
  END IF;

  INSERT INTO moderation_actions (actor_id, target_type, target_id, action)
    VALUES (actor, 'post', p_post_id::text, p_action || ':' || p_value::text);
END
$$;

CREATE OR REPLACE FUNCTION public.list_my_hidden_trybe_posts(p_trybe text)
RETURNS TABLE(id uuid, author_name text, hidden_at timestamptz)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public, pg_temp AS $$
  SELECT p.id, p.author_name, h.hidden_at
  FROM trybe_owner_post_holds h JOIN posts p ON p.id = h.post_id
  WHERE p.trybe = p_trybe AND p.is_hidden AND NOT p.official
    AND ((h.actor_id = auth.uid() AND (owns_trybe_moderation(p_trybe) OR is_trybe_post_moderator(p_trybe)))
      OR (h.delegated AND owns_trybe_member_roster(p_trybe)))
    AND (p.audience <> 'subscribers' OR p.author_id = auth.uid()
      OR creator_membership_benefit(auth.uid(), p.author_id, 'trybePosts'))
    AND NOT EXISTS (SELECT 1 FROM moderation_actions entry
      WHERE target_type = 'post' AND target_id = p.id::text AND action = 'author_removed')
  ORDER BY h.hidden_at DESC, p.id LIMIT 50
$$;

REVOKE ALL ON FUNCTION public.is_trybe_post_moderator(text),
  public.my_moderated_trybes(), public.set_trybe_post_moderator(text, uuid, boolean),
  public.clear_transferred_trybe_moderators(), public.list_my_trybe_member_roster(text, uuid)
  FROM PUBLIC, anon, authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.my_moderated_trybes(),
  public.set_trybe_post_moderator(text, uuid, boolean), public.list_my_trybe_member_roster(text, uuid)
  TO authenticated;

INSERT INTO public.launch_schema_versions(version) VALUES ('0099_trybe_post_moderator_roles');
COMMIT;
