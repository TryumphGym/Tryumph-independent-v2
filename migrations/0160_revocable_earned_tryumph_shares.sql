BEGIN;

CREATE TABLE public.member_earned_tryumph_shares (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  owner_id uuid NOT NULL,
  achievement text NOT NULL,
  audience text NOT NULL CHECK (audience IN ('friend', 'partner', 'trybe')),
  recipient_id uuid REFERENCES auth.users(id) ON DELETE CASCADE,
  trybe_id text,
  post_id uuid UNIQUE REFERENCES public.posts(id) ON DELETE CASCADE,
  created_at timestamptz NOT NULL DEFAULT now(),
  FOREIGN KEY (owner_id, achievement)
    REFERENCES public.member_earned_tryumphs(user_id, achievement) ON DELETE CASCADE,
  CHECK (
    (audience = 'trybe' AND trybe_id IS NOT NULL AND post_id IS NOT NULL AND recipient_id IS NULL)
    OR (audience IN ('friend', 'partner') AND recipient_id IS NOT NULL
      AND recipient_id <> owner_id AND trybe_id IS NULL AND post_id IS NULL)
  )
);

CREATE UNIQUE INDEX member_earned_tryumph_share_person
  ON public.member_earned_tryumph_shares(owner_id, achievement, audience, recipient_id)
  WHERE recipient_id IS NOT NULL;
CREATE UNIQUE INDEX member_earned_tryumph_share_trybe
  ON public.member_earned_tryumph_shares(owner_id, achievement, trybe_id)
  WHERE trybe_id IS NOT NULL;
CREATE INDEX member_earned_tryumph_share_inbox
  ON public.member_earned_tryumph_shares(recipient_id, created_at DESC)
  WHERE recipient_id IS NOT NULL;

ALTER TABLE public.member_earned_tryumph_shares ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.member_earned_tryumph_shares FROM PUBLIC, anon, authenticated;

-- This predicate is internal. It is shared by the sender's target lookup and
-- the recipient's live read, so a stale client cannot grant or recover access.
CREATE FUNCTION public.can_share_member_tryumph_with(
  p_sender uuid, p_recipient uuid, p_audience text
) RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path = '' AS $share$
  SELECT p_audience IN ('friend', 'partner')
    AND public.account_can_act(p_sender, false)
    AND public.account_can_act(p_recipient, false)
    AND EXISTS (
      SELECT 1
      FROM public.friendships sender
      JOIN public.friendships recipient
        ON recipient.user_id = sender.friend_id AND recipient.friend_id = sender.user_id
      WHERE sender.user_id = p_sender AND sender.friend_id = p_recipient
        AND (p_audience = 'friend' OR (sender.partner AND recipient.partner))
    )
    AND NOT EXISTS (
      SELECT 1 FROM public.message_controls c WHERE c.blocked AND (
        (c.user_id = p_sender AND c.other_id = p_recipient)
        OR (c.user_id = p_recipient AND c.other_id = p_sender)
      )
    )
$share$;

CREATE FUNCTION public.share_my_earned_tryumph(
  p_owner uuid, p_achievement text, p_audience text, p_target text
) RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $share$
DECLARE
  new_post uuid;
  recipient uuid;
BEGIN
  IF p_owner IS NULL OR p_owner IS DISTINCT FROM auth.uid()
    OR NOT public.account_can_act(p_owner, true)
    OR NOT EXISTS (
      SELECT 1 FROM public.member_earned_tryumphs a
      JOIN public.profiles p ON p.id = a.user_id AND p.role = 'member'
      WHERE a.user_id = p_owner AND a.achievement = p_achievement
    )
  THEN RAISE EXCEPTION 'Earned member Tryumph required' USING ERRCODE = '42501'; END IF;

  -- Serialize duplicate submissions before producing any ordinary feed posts.
  PERFORM pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended('tryumph-share:' || p_owner::text, 0));
  IF p_audience = 'trybe' THEN
    PERFORM 1 FROM public.trybe_memberships
    WHERE user_id = p_owner AND trybe_id = p_target FOR SHARE;
    IF NOT FOUND OR NOT public.can_see_trybe(p_target)
    THEN RAISE EXCEPTION 'Joined Trybe required' USING ERRCODE = '42501'; END IF;

    IF EXISTS (
      SELECT 1 FROM public.member_earned_tryumph_shares s
      WHERE s.owner_id = p_owner AND s.achievement = p_achievement AND s.trybe_id = p_target
    ) THEN RETURN; END IF;

    INSERT INTO public.posts(author_id, author_name, trybe, kind, text, visibility, audience)
    VALUES (p_owner, '', p_target, 'Achievement', 'I reached a personal fitness milestone!', 'private', 'community')
    RETURNING id INTO new_post;

    INSERT INTO public.member_earned_tryumph_shares(owner_id, achievement, audience, trybe_id, post_id)
    VALUES (p_owner, p_achievement, p_audience, p_target, new_post);
  ELSIF p_audience IN ('friend', 'partner') THEN
    recipient := p_target::uuid;
    -- Use the same row order as the existing relationship/block revocation triggers.
    PERFORM 1 FROM public.friendships
    WHERE (user_id = p_owner AND friend_id = recipient) OR (user_id = recipient AND friend_id = p_owner)
    ORDER BY user_id, friend_id FOR SHARE;
    IF NOT public.can_share_member_tryumph_with(p_owner, recipient, p_audience)
    THEN RAISE EXCEPTION 'Eligible friend or partner required' USING ERRCODE = '42501'; END IF;

    INSERT INTO public.member_earned_tryumph_shares(owner_id, achievement, audience, recipient_id)
    VALUES (p_owner, p_achievement, p_audience, recipient)
    ON CONFLICT DO NOTHING;
  ELSE
    RAISE EXCEPTION 'Unknown achievement audience' USING ERRCODE = '22023';
  END IF;
END
$share$;

CREATE FUNCTION public.withdraw_my_earned_tryumph_share(p_owner uuid, p_share uuid)
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $share$
BEGIN
  IF p_owner IS NULL OR p_owner IS DISTINCT FROM auth.uid()
  THEN RAISE EXCEPTION 'Member account required' USING ERRCODE = '42501'; END IF;

  DELETE FROM public.member_earned_tryumph_shares s
  WHERE s.id = p_share AND s.owner_id = p_owner;
END
$share$;

CREATE FUNCTION public.remove_earned_tryumph_share_post()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $share$
BEGIN
  DELETE FROM public.posts WHERE id = OLD.post_id AND author_id = OLD.owner_id;
  RETURN NULL;
END
$share$;

CREATE TRIGGER remove_earned_tryumph_share_post
AFTER DELETE ON public.member_earned_tryumph_shares
FOR EACH ROW WHEN (OLD.post_id IS NOT NULL)
EXECUTE FUNCTION public.remove_earned_tryumph_share_post();

CREATE FUNCTION public.my_earned_tryumph_share_options(p_owner uuid)
RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = '' AS $share$
BEGIN
  IF p_owner IS NULL OR p_owner IS DISTINCT FROM auth.uid()
    OR NOT public.account_can_act(p_owner, false)
  THEN RAISE EXCEPTION 'Account unavailable' USING ERRCODE = '42501'; END IF;
  RETURN jsonb_build_object(
    'friends', (
      SELECT coalesce(jsonb_agg(jsonb_build_object(
        'id', f.friend_id, 'name', p.name,
        'partner', public.can_share_member_tryumph_with(p_owner, f.friend_id, 'partner')
      ) ORDER BY p.name, f.friend_id), '[]'::jsonb)
      FROM public.friendships f JOIN public.profiles p ON p.id = f.friend_id
      WHERE f.user_id = p_owner AND public.can_share_member_tryumph_with(p_owner, f.friend_id, 'friend')
    ),
    'trybes', (
      SELECT coalesce(jsonb_agg(jsonb_build_object(
        'id', m.trybe_id, 'name', coalesce(t.name, m.trybe_id)
      ) ORDER BY coalesce(t.name, m.trybe_id), m.trybe_id), '[]'::jsonb)
      FROM public.trybe_memberships m LEFT JOIN public.trybes t ON t.id = m.trybe_id
      WHERE m.user_id = p_owner AND public.can_see_trybe(m.trybe_id)
    ),
    'outgoing', (
      SELECT coalesce(jsonb_agg(jsonb_build_object(
        'id', s.id, 'achievement', s.achievement, 'audience', s.audience,
        'targetName', coalesce(p.name, t.name, s.trybe_id, 'Previous connection')
      ) ORDER BY s.created_at DESC, s.id), '[]'::jsonb)
      FROM public.member_earned_tryumph_shares s
      LEFT JOIN public.profiles p ON p.id = s.recipient_id
      LEFT JOIN public.trybes t ON t.id = s.trybe_id
      WHERE s.owner_id = p_owner
    ),
    'incoming', (
      SELECT coalesce(jsonb_agg(jsonb_build_object('id', s.id, 'sender', p.name)
        ORDER BY s.created_at DESC, s.id), '[]'::jsonb)
      FROM public.member_earned_tryumph_shares s JOIN public.profiles p ON p.id = s.owner_id
      WHERE s.recipient_id = p_owner
        AND public.can_share_member_tryumph_with(s.owner_id, p_owner, s.audience)
    )
  );
END
$share$;

-- Remove durable consent when a relationship ends. It must never silently
-- return because two people later reconnect or undo a block.
CREATE FUNCTION public.revoke_member_tryumph_relationship_share()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $share$
BEGIN
  IF TG_TABLE_NAME = 'message_controls' THEN
    IF NEW.blocked THEN
      PERFORM 1 FROM public.friendships
      WHERE (user_id = NEW.user_id AND friend_id = NEW.other_id)
         OR (user_id = NEW.other_id AND friend_id = NEW.user_id)
      ORDER BY user_id, friend_id FOR UPDATE;
      DELETE FROM public.member_earned_tryumph_shares
      WHERE (owner_id = NEW.user_id AND recipient_id = NEW.other_id)
         OR (owner_id = NEW.other_id AND recipient_id = NEW.user_id);
    END IF;
  ELSIF TG_OP = 'DELETE' THEN
    DELETE FROM public.member_earned_tryumph_shares
    WHERE (owner_id = OLD.user_id AND recipient_id = OLD.friend_id)
       OR (owner_id = OLD.friend_id AND recipient_id = OLD.user_id);
  ELSIF OLD.partner AND NOT NEW.partner THEN
    DELETE FROM public.member_earned_tryumph_shares
    WHERE audience = 'partner' AND (
      (owner_id = OLD.user_id AND recipient_id = OLD.friend_id)
      OR (owner_id = OLD.friend_id AND recipient_id = OLD.user_id)
    );
  END IF;
  RETURN NULL;
END
$share$;

CREATE TRIGGER revoke_earned_tryumph_on_friendship_change
AFTER DELETE OR UPDATE OF partner ON public.friendships
FOR EACH ROW EXECUTE FUNCTION public.revoke_member_tryumph_relationship_share();
CREATE TRIGGER revoke_earned_tryumph_on_block
AFTER INSERT OR UPDATE OF blocked ON public.message_controls
FOR EACH ROW EXECUTE FUNCTION public.revoke_member_tryumph_relationship_share();

CREATE FUNCTION public.revoke_member_tryumph_trybe_share()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $share$
BEGIN
  DELETE FROM public.member_earned_tryumph_shares s
  WHERE s.owner_id = OLD.user_id AND s.trybe_id = OLD.trybe_id;
  RETURN NULL;
END
$share$;

CREATE TRIGGER revoke_earned_tryumph_on_trybe_departure
AFTER DELETE ON public.trybe_memberships
FOR EACH ROW EXECUTE FUNCTION public.revoke_member_tryumph_trybe_share();

REVOKE ALL ON FUNCTION public.can_share_member_tryumph_with(uuid, uuid, text),
  public.share_my_earned_tryumph(uuid, text, text, text),
  public.withdraw_my_earned_tryumph_share(uuid, uuid), public.my_earned_tryumph_share_options(uuid),
  public.revoke_member_tryumph_relationship_share(), public.revoke_member_tryumph_trybe_share(),
  public.remove_earned_tryumph_share_post()
  FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.share_my_earned_tryumph(uuid, text, text, text),
  public.withdraw_my_earned_tryumph_share(uuid, uuid), public.my_earned_tryumph_share_options(uuid)
  TO authenticated;

COMMIT;
