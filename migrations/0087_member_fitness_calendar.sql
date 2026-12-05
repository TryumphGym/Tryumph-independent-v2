BEGIN;

CREATE TABLE public.member_calendar_plans (
  member_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  id uuid NOT NULL,
  title text NOT NULL CHECK (char_length(btrim(title)) BETWEEN 1 AND 120),
  starts_at timestamptz NOT NULL CHECK (isfinite(starts_at)),
  PRIMARY KEY (member_id, id)
);
CREATE INDEX member_calendar_plans_by_date
  ON public.member_calendar_plans (member_id, starts_at);

CREATE TABLE public.member_calendar_shares (
  member_id uuid NOT NULL,
  plan_id uuid NOT NULL,
  partner_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  PRIMARY KEY (member_id, plan_id, partner_id),
  FOREIGN KEY (member_id, plan_id)
    REFERENCES public.member_calendar_plans(member_id, id) ON DELETE CASCADE,
  CHECK (member_id <> partner_id)
);
CREATE INDEX member_calendar_shares_by_partner
  ON public.member_calendar_shares (partner_id, member_id);

ALTER TABLE public.member_calendar_plans ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.member_calendar_shares ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.member_calendar_plans, public.member_calendar_shares
  FROM PUBLIC, anon, authenticated;

CREATE FUNCTION public.member_calendar_partners()
RETURNS TABLE (partner_id uuid, partner_name text)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public, pg_temp AS $$
  SELECT f.friend_id, p.name
  FROM friendships f
  JOIN friendships reciprocal ON reciprocal.user_id = f.friend_id
    AND reciprocal.friend_id = f.user_id AND reciprocal.partner
  JOIN profiles p ON p.id = f.friend_id AND p.role = 'member'
  WHERE f.user_id = auth.uid() AND f.partner
    AND EXISTS (SELECT 1 FROM profiles owner WHERE owner.id = f.user_id AND owner.role = 'member')
    AND account_can_act(f.user_id, false) AND account_can_act(f.friend_id, false)
    AND NOT EXISTS (
      SELECT 1 FROM message_controls c WHERE c.blocked AND (
        (c.user_id = f.user_id AND c.other_id = f.friend_id)
        OR (c.user_id = f.friend_id AND c.other_id = f.user_id)
      )
    )
  ORDER BY p.name, f.friend_id
$$;

CREATE FUNCTION public.save_member_calendar_plan(p_id uuid, p_title text, p_starts_at timestamptz)
RETURNS void
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_temp AS $$
DECLARE member uuid := auth.uid();
BEGIN
  IF member IS NULL OR p_id IS NULL OR NOT account_can_act(member, false)
     OR NOT EXISTS (SELECT 1 FROM profiles WHERE id = member AND role = 'member') THEN
    RAISE EXCEPTION 'Member account required';
  END IF;
  INSERT INTO member_calendar_plans (member_id, id, title, starts_at)
  VALUES (member, p_id, btrim(p_title), p_starts_at)
  ON CONFLICT (member_id, id) DO UPDATE SET title = excluded.title, starts_at = excluded.starts_at;
END
$$;

CREATE FUNCTION public.delete_member_calendar_plan(p_id uuid) RETURNS void
LANGUAGE sql SECURITY DEFINER SET search_path = public, pg_temp AS $$
  DELETE FROM member_calendar_plans WHERE member_id = auth.uid() AND id = p_id
$$;

CREATE FUNCTION public.share_member_calendar_plan(p_plan uuid, p_partner uuid, p_enabled boolean)
RETURNS void
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_temp AS $$
DECLARE member uuid := auth.uid();
BEGIN
  IF member IS NULL OR p_partner IS NULL OR p_enabled IS NULL THEN
    RAISE EXCEPTION 'Member and partner required';
  END IF;
  IF NOT p_enabled THEN
    DELETE FROM member_calendar_shares WHERE member_id = member AND plan_id = p_plan AND partner_id = p_partner;
    RETURN;
  END IF;

  -- Lock both relationship rows through the grant so a concurrent unpartner
  -- or friend deletion cannot leave a share live after consent ends.
  PERFORM 1 FROM friendships
  WHERE (user_id = member AND friend_id = p_partner)
     OR (user_id = p_partner AND friend_id = member)
  ORDER BY user_id, friend_id FOR SHARE;
  IF NOT EXISTS (SELECT 1 FROM member_calendar_partners() p WHERE p.partner_id = p_partner)
     OR NOT EXISTS (SELECT 1 FROM member_calendar_plans WHERE member_id = member AND id = p_plan) THEN
    RAISE EXCEPTION 'An owned activity and mutual accountability partner are required';
  END IF;
  INSERT INTO member_calendar_shares (member_id, plan_id, partner_id)
  VALUES (member, p_plan, p_partner)
  ON CONFLICT DO NOTHING;
END
$$;

CREATE FUNCTION public.revoke_calendar_friend_shares() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_temp AS $$
BEGIN
  IF TG_OP = 'DELETE' OR (OLD.partner AND NOT NEW.partner) THEN
    DELETE FROM member_calendar_shares
    WHERE (member_id = OLD.user_id AND partner_id = OLD.friend_id)
       OR (member_id = OLD.friend_id AND partner_id = OLD.user_id);
  END IF;
  RETURN NULL;
END
$$;

CREATE TRIGGER calendar_shares_end_with_partnership
AFTER DELETE OR UPDATE OF partner ON public.friendships
FOR EACH ROW EXECUTE FUNCTION public.revoke_calendar_friend_shares();

CREATE FUNCTION public.revoke_calendar_blocked_shares() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_temp AS $$
BEGIN
  IF NEW.blocked THEN
    -- Use the same lock order as sharing. This prevents a grant racing a
    -- new block from resurfacing if the pair later unblocks.
    PERFORM 1 FROM friendships
    WHERE (user_id = NEW.user_id AND friend_id = NEW.other_id)
       OR (user_id = NEW.other_id AND friend_id = NEW.user_id)
    ORDER BY user_id, friend_id FOR UPDATE;
    DELETE FROM member_calendar_shares
    WHERE (member_id = NEW.user_id AND partner_id = NEW.other_id)
       OR (member_id = NEW.other_id AND partner_id = NEW.user_id);
  END IF;
  RETURN NULL;
END
$$;

CREATE TRIGGER calendar_shares_end_on_block
AFTER INSERT OR UPDATE OF blocked ON public.message_controls
FOR EACH ROW EXECUTE FUNCTION public.revoke_calendar_blocked_shares();

CREATE FUNCTION public.list_member_calendar(p_from timestamptz, p_until timestamptz)
RETURNS TABLE (
  id text, kind text, title text, starts_at timestamptz, status text,
  owner_name text, shared_with uuid[]
)
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = public, pg_temp AS $$
DECLARE member uuid := auth.uid();
BEGIN
  IF member IS NULL OR NOT EXISTS (SELECT 1 FROM profiles actor WHERE actor.id = member AND actor.role = 'member')
     OR NOT account_can_act(member, false) OR p_from IS NULL OR p_until IS NULL
     OR NOT isfinite(p_from) OR NOT isfinite(p_until)
     OR p_until <= p_from OR p_until - p_from > interval '93 days' THEN
    RAISE EXCEPTION 'A member and a bounded calendar window are required';
  END IF;
  RETURN QUERY
  WITH events AS (
    SELECT p.id::text id, 'plan'::text kind, p.title, p.starts_at, 'scheduled'::text status,
      NULL::text owner_name,
      ARRAY(SELECT s.partner_id FROM member_calendar_shares s
        WHERE s.member_id = member AND s.plan_id = p.id ORDER BY s.partner_id) shared_with
    FROM member_calendar_plans p WHERE p.member_id = member

    UNION ALL
    SELECT concat(s.member_id, '/', p.id), 'partner_plan', p.title, p.starts_at,
      'scheduled', a.partner_name, '{}'::uuid[]
    FROM member_calendar_shares s
    JOIN member_calendar_plans p ON p.member_id = s.member_id AND p.id = s.plan_id
    JOIN member_calendar_partners() a ON a.partner_id = s.member_id
    WHERE s.partner_id = member

    UNION ALL
    SELECT l.id::text, 'live', l.title, l.starts_at,
      CASE WHEN a.status = 'cancelled' THEN 'cancelled' ELSE l.status END,
      NULL, '{}'::uuid[]
    FROM live_room_access a JOIN live_sessions l ON l.id = a.session_id
    WHERE a.user_id = member AND a.status IN ('pending', 'paid', 'cancelled')

    UNION ALL
    SELECT concat(b.trainer_id, '/', b.starts_at), 'private', 'Private training appointment',
      b.starts_at, CASE
        WHEN b.status IN ('cancelled', 'refunded', 'transferred') THEN 'cancelled'
        WHEN b.status = 'credential_hold' THEN 'on_hold'
        ELSE 'scheduled' END,
      NULL, '{}'::uuid[]
    FROM (
      SELECT DISTINCT ON (own.trainer_id, own.starts_at) own.trainer_id, own.starts_at, own.status
      FROM private_session_access own WHERE own.member_id = member
      ORDER BY own.trainer_id, own.starts_at, own.created_at DESC, own.checkout_id DESC
    ) b

    UNION ALL
    SELECT concat(p.friend_id, '/', l.id), 'partner_live', l.title, l.starts_at, l.status,
      p.friend_name, '{}'::uuid[]
    FROM partner_reservations() p
    CROSS JOIN LATERAL jsonb_array_elements_text(p.reservations) r(session_id)
    JOIN live_sessions l ON l.id = r.session_id::uuid
    WHERE l.starts_at >= now() AND l.status IN ('scheduled', 'live')
  )
  SELECT e.id, e.kind, e.title, e.starts_at, e.status, e.owner_name, e.shared_with
  FROM events e
  WHERE e.starts_at >= p_from AND e.starts_at < p_until
  ORDER BY e.starts_at, e.kind, e.id;
END
$$;

REVOKE ALL ON FUNCTION public.member_calendar_partners(),
  public.save_member_calendar_plan(uuid, text, timestamptz), public.delete_member_calendar_plan(uuid),
  public.share_member_calendar_plan(uuid, uuid, boolean), public.list_member_calendar(timestamptz, timestamptz),
  public.revoke_calendar_friend_shares(), public.revoke_calendar_blocked_shares()
FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.member_calendar_partners(),
  public.save_member_calendar_plan(uuid, text, timestamptz), public.delete_member_calendar_plan(uuid),
  public.share_member_calendar_plan(uuid, uuid, boolean), public.list_member_calendar(timestamptz, timestamptz)
TO authenticated;

COMMIT;
