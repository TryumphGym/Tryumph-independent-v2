BEGIN;

ALTER TABLE public.member_calendar_plans
  ADD COLUMN workout_id uuid REFERENCES public.trainer_videos(id) ON DELETE SET NULL;

CREATE TABLE public.member_workout_invitations (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  sender_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  recipient_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  workout_id uuid NOT NULL REFERENCES public.trainer_videos(id) ON DELETE CASCADE,
  state text NOT NULL DEFAULT 'pending' CHECK (state IN ('pending', 'accepted', 'declined', 'withdrawn')),
  created_at timestamptz NOT NULL DEFAULT now(),
  CHECK (sender_id <> recipient_id)
);
CREATE UNIQUE INDEX member_active_workout_invitation
  ON public.member_workout_invitations (sender_id, recipient_id, workout_id)
  WHERE state IN ('pending', 'accepted');
CREATE INDEX member_workout_invitations_by_recipient
  ON public.member_workout_invitations (recipient_id, created_at DESC);
CREATE INDEX member_workout_invitations_by_sender
  ON public.member_workout_invitations (sender_id, created_at DESC);

ALTER TABLE public.member_workout_invitations ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.member_workout_invitations FROM PUBLIC, anon, authenticated;

CREATE FUNCTION public.send_member_workout_invitation(p_partner uuid, p_workout uuid)
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_temp AS $$
DECLARE member uuid := auth.uid();
BEGIN
  PERFORM 1 FROM friendships
  WHERE (user_id = member AND friend_id = p_partner)
     OR (user_id = p_partner AND friend_id = member)
  ORDER BY user_id, friend_id FOR SHARE;
  IF NOT EXISTS (SELECT 1 FROM member_calendar_partners() p WHERE p.partner_id = p_partner)
     OR NOT EXISTS (SELECT 1 FROM public_workout_catalog w WHERE w.id = p_workout) THEN
    RAISE EXCEPTION 'A public workout and mutual accountability partner are required';
  END IF;

  PERFORM pg_advisory_xact_lock(hashtextextended('workout-invitation:' || member, 0));
  IF EXISTS (
    SELECT 1 FROM member_workout_invitations
    WHERE sender_id = member AND recipient_id = p_partner AND workout_id = p_workout
      AND state IN ('pending', 'accepted')
  ) THEN
    RETURN;
  END IF;
  IF (SELECT count(*) FROM member_workout_invitations
      WHERE sender_id = member AND created_at >= now() - interval '24 hours') >= 20 THEN
    RAISE EXCEPTION 'Workout invitation limit reached';
  END IF;
  INSERT INTO member_workout_invitations (sender_id, recipient_id, workout_id)
  VALUES (member, p_partner, p_workout);
END
$$;

CREATE FUNCTION public.respond_member_workout_invitation(
  p_invite uuid, p_accept boolean, p_starts_at timestamptz DEFAULT NULL
) RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_temp AS $$
DECLARE
  member uuid := auth.uid();
  sender uuid;
  invitation member_workout_invitations%ROWTYPE;
  workout_title text;
BEGIN
  IF p_accept IS NULL THEN RAISE EXCEPTION 'An invitation response is required'; END IF;
  SELECT i.sender_id INTO sender FROM member_workout_invitations i
  WHERE i.id = p_invite AND i.recipient_id = member;
  PERFORM 1 FROM friendships
  WHERE (user_id = member AND friend_id = sender)
     OR (user_id = sender AND friend_id = member)
  ORDER BY user_id, friend_id FOR SHARE;
  IF NOT EXISTS (SELECT 1 FROM member_calendar_partners() p WHERE p.partner_id = sender) THEN
    RAISE EXCEPTION 'Workout invitation unavailable';
  END IF;
  SELECT * INTO invitation FROM member_workout_invitations AS i
  WHERE i.id = p_invite AND i.recipient_id = member FOR UPDATE;
  IF NOT FOUND OR invitation.state = 'withdrawn' THEN
    RAISE EXCEPTION 'Workout invitation unavailable';
  END IF;
  IF (p_accept AND invitation.state = 'accepted') OR
     (NOT p_accept AND invitation.state = 'declined') THEN
    RETURN;
  END IF;
  IF invitation.state <> 'pending' THEN RAISE EXCEPTION 'Workout invitation already answered'; END IF;

  IF p_accept THEN
    SELECT w.title INTO workout_title FROM public_workout_catalog w WHERE w.id = invitation.workout_id;
    IF workout_title IS NULL OR p_starts_at IS NULL OR NOT isfinite(p_starts_at)
       OR p_starts_at < now() - interval '1 minute' THEN
      RAISE EXCEPTION 'An available public workout and a future calendar time are required';
    END IF;
    -- The selected time belongs only to the accepting member. The sender
    -- can see acceptance, but the invitation stores no private plan data.
    INSERT INTO member_calendar_plans (member_id, id, title, starts_at, workout_id)
    VALUES (member, gen_random_uuid(), coalesce(nullif(left(btrim(workout_title), 120), ''), 'On-demand workout'),
      p_starts_at, invitation.workout_id);
  END IF;
  UPDATE member_workout_invitations
  SET state = CASE WHEN p_accept THEN 'accepted' ELSE 'declined' END
  WHERE id = invitation.id;
END
$$;

CREATE FUNCTION public.withdraw_member_workout_invitation(p_invite uuid) RETURNS void
LANGUAGE sql SECURITY DEFINER SET search_path = public, pg_temp AS $$
  UPDATE member_workout_invitations SET state = 'withdrawn'
  WHERE id = p_invite AND sender_id = auth.uid() AND state <> 'withdrawn'
$$;

CREATE FUNCTION public.list_member_workout_invitations()
RETURNS TABLE (
  id uuid, workout_id uuid, workout_title text, partner_name text,
  incoming boolean, state text, created_at timestamptz
)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public, pg_temp AS $$
  SELECT i.id, i.workout_id, w.title, p.partner_name, i.recipient_id = auth.uid(),
    i.state, i.created_at
  FROM member_workout_invitations i
  JOIN member_calendar_partners() p ON
    (i.sender_id = auth.uid() AND i.recipient_id = p.partner_id)
    OR (i.recipient_id = auth.uid() AND i.sender_id = p.partner_id)
  JOIN public_workout_catalog w ON w.id = i.workout_id
  WHERE i.state <> 'withdrawn'
  ORDER BY i.created_at DESC, i.id
  LIMIT 100
$$;

ALTER FUNCTION public.list_member_calendar(timestamptz, timestamptz)
  RENAME TO list_member_calendar_before_workout_links;
REVOKE ALL ON FUNCTION public.list_member_calendar_before_workout_links(timestamptz, timestamptz)
FROM PUBLIC, anon, authenticated, service_role;
CREATE FUNCTION public.list_member_calendar(p_from timestamptz, p_until timestamptz)
RETURNS TABLE (
  id text, kind text, title text, starts_at timestamptz, status text,
  owner_name text, shared_with uuid[], workout_id uuid
)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public, pg_temp AS $$
  SELECT e.id, e.kind, e.title, e.starts_at, e.status, e.owner_name, e.shared_with, w.id
  FROM list_member_calendar_before_workout_links(p_from, p_until) e
  LEFT JOIN member_calendar_plans p ON
    e.kind = 'plan' AND p.member_id = auth.uid()
    AND p.id = CASE WHEN e.kind = 'plan' THEN e.id::uuid END
  LEFT JOIN public_workout_catalog w ON w.id = p.workout_id
  ORDER BY e.starts_at, e.kind, e.id
$$;

CREATE OR REPLACE FUNCTION public.revoke_calendar_friend_shares() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_temp AS $$
BEGIN
  IF TG_OP = 'DELETE' OR (OLD.partner AND NOT NEW.partner) THEN
    DELETE FROM member_calendar_shares
    WHERE (member_id = OLD.user_id AND partner_id = OLD.friend_id)
       OR (member_id = OLD.friend_id AND partner_id = OLD.user_id);
    UPDATE member_workout_invitations SET state = 'withdrawn'
    WHERE state <> 'withdrawn' AND (
      (sender_id = OLD.user_id AND recipient_id = OLD.friend_id)
      OR (sender_id = OLD.friend_id AND recipient_id = OLD.user_id)
    );
  END IF;
  RETURN NULL;
END
$$;
CREATE OR REPLACE FUNCTION public.revoke_calendar_blocked_shares() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_temp AS $$
BEGIN
  IF NEW.blocked THEN
    PERFORM 1 FROM friendships
    WHERE (user_id = NEW.user_id AND friend_id = NEW.other_id)
       OR (user_id = NEW.other_id AND friend_id = NEW.user_id)
    ORDER BY user_id, friend_id FOR UPDATE;
    DELETE FROM member_calendar_shares
    WHERE (member_id = NEW.user_id AND partner_id = NEW.other_id)
       OR (member_id = NEW.other_id AND partner_id = NEW.user_id);
    UPDATE member_workout_invitations SET state = 'withdrawn'
    WHERE state <> 'withdrawn' AND (
      (sender_id = NEW.user_id AND recipient_id = NEW.other_id)
      OR (sender_id = NEW.other_id AND recipient_id = NEW.user_id)
    );
  END IF;
  RETURN NULL;
END
$$;

REVOKE ALL ON FUNCTION public.send_member_workout_invitation(uuid, uuid),
  public.respond_member_workout_invitation(uuid, boolean, timestamptz),
  public.withdraw_member_workout_invitation(uuid), public.list_member_workout_invitations(),
  public.list_member_calendar(timestamptz, timestamptz)
FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.send_member_workout_invitation(uuid, uuid),
  public.respond_member_workout_invitation(uuid, boolean, timestamptz),
  public.withdraw_member_workout_invitation(uuid), public.list_member_workout_invitations(),
  public.list_member_calendar(timestamptz, timestamptz)
TO authenticated;

COMMIT;
