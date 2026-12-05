BEGIN;

CREATE TABLE public.trybe_ownership_offers (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  trybe_id text NOT NULL REFERENCES public.trybes(id) ON DELETE CASCADE,
  owner_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  recipient_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  created_at timestamptz NOT NULL DEFAULT now(),
  expires_at timestamptz NOT NULL DEFAULT now() + interval '7 days',
  status text NOT NULL DEFAULT 'pending'
    CHECK (status IN ('pending', 'accepted', 'declined', 'withdrawn', 'expired')),
  decided_at timestamptz,
  CHECK (owner_id <> recipient_id),
  CHECK ((status = 'pending') = (decided_at IS NULL))
);
CREATE UNIQUE INDEX trybe_ownership_pending_group ON public.trybe_ownership_offers (trybe_id)
  WHERE status = 'pending';
CREATE INDEX trybe_ownership_inbox ON public.trybe_ownership_offers (recipient_id, expires_at)
  WHERE status = 'pending';
CREATE INDEX trybe_ownership_offer_history ON public.trybe_ownership_offers (trybe_id, created_at);
ALTER TABLE public.trybe_ownership_offers ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.trybe_ownership_offers FROM PUBLIC, anon, authenticated, service_role;

CREATE FUNCTION public.offer_trybe_ownership(p_trybe text, p_recipient uuid)
RETURNS uuid LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_temp AS $$
DECLARE actor uuid := auth.uid();
        pending trybe_ownership_offers%ROWTYPE;
        result uuid;
BEGIN
  IF actor IS NULL OR p_trybe IS NULL OR p_recipient IS NULL OR p_recipient = actor
  THEN RAISE EXCEPTION 'Trybe ownership offer unavailable'; END IF;
  PERFORM pg_advisory_xact_lock(hashtextextended('trybe-admission-mode:' || p_trybe, 0));
  IF NOT COALESCE(owns_trybe_member_roster(p_trybe), false) OR NOT account_can_act(p_recipient, true)
  THEN RAISE EXCEPTION 'Trybe ownership offer unavailable'; END IF;
  -- Membership can be deleted by the member directly. Take its key-share
  -- lock before touching offers so that the departure trigger can finish.
  PERFORM 1 FROM trybe_memberships WHERE trybe_id = p_trybe AND user_id = p_recipient FOR KEY SHARE;
  IF NOT FOUND THEN RAISE EXCEPTION 'Trybe ownership offer unavailable'; END IF;
  UPDATE trybe_ownership_offers SET status = 'expired', decided_at = now()
    WHERE trybe_id = p_trybe AND status = 'pending' AND expires_at <= now();
  SELECT * INTO pending FROM trybe_ownership_offers WHERE trybe_id = p_trybe AND status = 'pending';
  IF FOUND THEN
    IF pending.recipient_id = p_recipient THEN RETURN pending.id; END IF;
    RAISE EXCEPTION 'Withdraw the pending ownership offer before choosing another member';
  END IF;
  IF (SELECT count(*) FROM trybe_ownership_offers WHERE trybe_id = p_trybe
      AND created_at >= now() - interval '1 day') >= 3
  THEN RAISE EXCEPTION 'Daily ownership offer limit reached'; END IF;
  IF EXISTS (SELECT 1 FROM trybe_ownership_offers WHERE trybe_id = p_trybe
      AND recipient_id = p_recipient AND status = 'declined' AND expires_at > now())
  THEN RAISE EXCEPTION 'Trybe ownership offer unavailable'; END IF;
  INSERT INTO trybe_ownership_offers (trybe_id, owner_id, recipient_id)
    VALUES (p_trybe, actor, p_recipient) RETURNING id INTO result;
  RETURN result;
END
$$;

CREATE FUNCTION public.list_my_trybe_ownership_offers()
RETURNS TABLE(id uuid, trybe_id text, trybe_name text, owner_name text, expires_at timestamptz)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public, pg_temp AS $$
  SELECT o.id, o.trybe_id, t.name, p.name, o.expires_at
  FROM trybe_ownership_offers o
  JOIN trybes t ON t.id = o.trybe_id AND t.owner_id = o.owner_id AND t.kind = 'member'
  JOIN trybe_memberships m ON m.trybe_id = o.trybe_id AND m.user_id = o.recipient_id
  JOIN profiles p ON p.id = o.owner_id
  WHERE o.recipient_id = auth.uid() AND o.status = 'pending' AND o.expires_at > now()
    AND account_can_act(auth.uid(), true) AND account_can_act(o.owner_id, true)
  ORDER BY o.created_at DESC LIMIT 50
$$;

CREATE FUNCTION public.my_outgoing_trybe_ownership_offer(p_trybe text)
RETURNS TABLE(id uuid, recipient_name text, expires_at timestamptz)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public, pg_temp AS $$
  SELECT o.id, p.name, o.expires_at
  FROM trybe_ownership_offers o JOIN profiles p ON p.id = o.recipient_id
  WHERE o.trybe_id = p_trybe AND o.owner_id = auth.uid()
    AND owns_trybe_member_roster(p_trybe) AND o.status = 'pending' AND o.expires_at > now()
$$;

CREATE FUNCTION public.withdraw_trybe_ownership_offer(p_offer uuid)
RETURNS text LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_temp AS $$
DECLARE target text;
        prior text;
BEGIN
  SELECT o.trybe_id INTO target FROM trybe_ownership_offers o
    WHERE o.id = p_offer AND o.owner_id = auth.uid();
  IF NOT FOUND THEN RAISE EXCEPTION 'Trybe ownership offer unavailable'; END IF;
  PERFORM pg_advisory_xact_lock(hashtextextended('trybe-admission-mode:' || target, 0));
  IF NOT COALESCE(owns_trybe_member_roster(target), false)
  THEN RAISE EXCEPTION 'Trybe ownership offer unavailable'; END IF;
  SELECT status INTO prior FROM trybe_ownership_offers WHERE id = p_offer FOR UPDATE;
  IF prior = 'withdrawn' THEN RETURN prior; END IF;
  IF prior IS DISTINCT FROM 'pending' THEN RAISE EXCEPTION 'Trybe ownership offer unavailable'; END IF;
  UPDATE trybe_ownership_offers SET status = 'withdrawn', decided_at = now() WHERE id = p_offer;
  RETURN 'withdrawn';
END
$$;

CREATE FUNCTION public.decide_trybe_ownership_offer(p_offer uuid, p_accept boolean)
RETURNS text LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_temp AS $$
DECLARE actor uuid := auth.uid();
        current_trybe trybes%ROWTYPE;
        transfer trybe_ownership_offers%ROWTYPE;
        target text;
        current_member boolean;
        wanted text := CASE WHEN p_accept THEN 'accepted' ELSE 'declined' END;
BEGIN
  IF actor IS NULL OR p_accept IS NULL THEN RAISE EXCEPTION 'Trybe ownership offer unavailable'; END IF;
  SELECT o.trybe_id INTO target FROM trybe_ownership_offers o
    WHERE o.id = p_offer AND o.recipient_id = actor;
  IF NOT FOUND THEN RAISE EXCEPTION 'Trybe ownership offer unavailable'; END IF;

  SELECT * INTO current_trybe FROM trybes WHERE id = target AND kind = 'member' FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'Trybe ownership offer unavailable'; END IF;
  PERFORM pg_advisory_xact_lock(hashtextextended('trybe-admission-mode:' || target, 0));
  PERFORM 1 FROM trybe_memberships WHERE trybe_id = target AND user_id = actor FOR KEY SHARE;
  current_member := FOUND;
  SELECT * INTO transfer FROM trybe_ownership_offers WHERE id = p_offer AND recipient_id = actor FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'Trybe ownership offer unavailable'; END IF;
  IF transfer.status = wanted AND (wanted = 'declined' OR current_trybe.owner_id = actor)
  THEN RETURN wanted; END IF;
  IF transfer.status <> 'pending' OR transfer.expires_at <= now()
    OR current_trybe.owner_id <> transfer.owner_id
    OR NOT account_can_act(actor, true) OR NOT account_can_act(transfer.owner_id, true)
    OR NOT current_member
  THEN RAISE EXCEPTION 'Trybe ownership offer unavailable'; END IF;

  UPDATE trybe_ownership_offers SET status = wanted, decided_at = now() WHERE id = p_offer;
  IF p_accept THEN
    -- The ownership trigger enforces the member cap and current eligibility.
    -- Any refusal rolls back the decision as well as the ownership change.
    UPDATE trybes SET owner_id = actor WHERE id = target;
  END IF;
  INSERT INTO moderation_actions (actor_id, target_type, target_id, action, note)
    VALUES (actor, 'trybe', target, 'ownership_offer_' || wanted, p_offer::text);
  RETURN wanted;
END
$$;

CREATE FUNCTION public.close_stale_trybe_ownership_offers() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_temp AS $$
BEGIN
  IF TG_TABLE_NAME = 'trybes' THEN
    UPDATE trybe_ownership_offers SET status = 'withdrawn', decided_at = now()
      WHERE trybe_id = OLD.id AND status = 'pending';
  ELSE
    UPDATE trybe_ownership_offers SET status = 'withdrawn', decided_at = now()
      WHERE trybe_id = OLD.trybe_id AND recipient_id = OLD.user_id AND status = 'pending';
  END IF;
  RETURN OLD;
END
$$;
CREATE TRIGGER trybe_ownership_offer_on_group_change
  AFTER UPDATE OF owner_id, kind, admission_mode ON public.trybes FOR EACH ROW
  WHEN ((OLD.owner_id, OLD.kind, OLD.admission_mode) IS DISTINCT FROM
    (NEW.owner_id, NEW.kind, NEW.admission_mode))
  EXECUTE FUNCTION public.close_stale_trybe_ownership_offers();
CREATE TRIGGER trybe_ownership_offer_on_leave AFTER DELETE ON public.trybe_memberships
  FOR EACH ROW EXECUTE FUNCTION public.close_stale_trybe_ownership_offers();

REVOKE ALL ON FUNCTION public.offer_trybe_ownership(text, uuid), public.list_my_trybe_ownership_offers(),
  public.my_outgoing_trybe_ownership_offer(text), public.withdraw_trybe_ownership_offer(uuid),
  public.decide_trybe_ownership_offer(uuid, boolean), public.close_stale_trybe_ownership_offers()
  FROM PUBLIC, anon, authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.offer_trybe_ownership(text, uuid), public.list_my_trybe_ownership_offers(),
  public.my_outgoing_trybe_ownership_offer(text), public.withdraw_trybe_ownership_offer(uuid),
  public.decide_trybe_ownership_offer(uuid, boolean) TO authenticated;

INSERT INTO public.launch_schema_versions(version) VALUES ('0102_trybe_ownership_transfer');
COMMIT;
