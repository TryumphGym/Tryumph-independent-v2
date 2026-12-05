BEGIN;

ALTER TABLE public.trybes ADD COLUMN description text NOT NULL DEFAULT ''
  CHECK (length(description) <= 1000);

-- The checked-in foundation and inspected hosted schema use different names
-- for the exact same one-column ownership limit.
DO $$
DECLARE constraint_name text;
BEGIN
  FOR constraint_name IN SELECT conname FROM pg_constraint
    WHERE conrelid = 'public.trybes'::regclass AND contype = 'u'
      AND conkey = ARRAY[(SELECT attnum FROM pg_attribute
        WHERE attrelid = 'public.trybes'::regclass AND attname = 'owner_id')]
  LOOP
    EXECUTE format('ALTER TABLE public.trybes DROP CONSTRAINT %I', constraint_name);
  END LOOP;
END
$$;
DROP INDEX IF EXISTS public.trybes_one_per_owner;
CREATE INDEX trybes_owner_lookup ON public.trybes (owner_id, created_at);
REVOKE INSERT, UPDATE ON public.trybes FROM PUBLIC, anon, authenticated;

CREATE FUNCTION public.guard_trybe_ownership_limit() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_temp AS $$
BEGIN
  IF NEW.kind <> 'member' OR (TG_OP = 'UPDATE' AND OLD.kind = NEW.kind AND OLD.owner_id = NEW.owner_id)
  THEN RETURN NEW; END IF;
  PERFORM pg_advisory_xact_lock(hashtextextended('trybe-ownership:' || NEW.owner_id, 0));
  IF NOT account_can_act(NEW.owner_id, true)
  THEN RAISE EXCEPTION 'Trybe creation is unavailable for this account'; END IF;
  IF NOT trainer_is_eligible(NEW.owner_id, false) AND (SELECT count(*) FROM trybes
      WHERE owner_id = NEW.owner_id AND kind = 'member' AND id <> NEW.id) >= 2
  THEN RAISE EXCEPTION 'Members may own up to two Trybes'; END IF;
  IF TG_OP = 'INSERT' AND (SELECT count(*) FROM trybes WHERE owner_id = NEW.owner_id AND kind = 'member'
      AND created_at >= now() - interval '1 day') >= 5
  THEN RAISE EXCEPTION 'Daily Trybe creation limit reached'; END IF;
  RETURN NEW;
END
$$;
CREATE TRIGGER trybe_ownership_limit BEFORE INSERT OR UPDATE OF owner_id, kind
  ON public.trybes FOR EACH ROW EXECUTE FUNCTION public.guard_trybe_ownership_limit();

CREATE FUNCTION public.create_member_trybe(p_name text, p_description text, p_admission_mode text, p_request uuid)
RETURNS text LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_temp AS $$
DECLARE owner uuid := auth.uid();
        result text := 'group-' || p_request::text;
        existing trybes%ROWTYPE;
BEGIN
  IF owner IS NULL OR NOT EXISTS (SELECT 1 FROM profiles WHERE id = owner AND role IN ('member', 'trainer'))
    OR NOT account_can_act(owner, true)
  THEN RAISE EXCEPTION 'Trybe creation is unavailable for this account'; END IF;
  IF length(trim(COALESCE(p_name, ''))) NOT BETWEEN 1 AND 120
    OR length(trim(COALESCE(p_description, ''))) > 1000
    OR p_admission_mode IS NULL OR p_admission_mode NOT IN ('public', 'approval', 'invitation') OR p_request IS NULL
  THEN RAISE EXCEPTION 'Invalid Trybe settings'; END IF;
  PERFORM pg_advisory_xact_lock(hashtextextended('trybe-ownership:' || owner, 0));
  SELECT * INTO existing FROM trybes WHERE id = result;
  IF FOUND THEN
    IF existing.owner_id = owner AND existing.kind = 'member' AND existing.name = trim(p_name)
      AND existing.description = trim(COALESCE(p_description, '')) AND existing.admission_mode = p_admission_mode
    THEN RETURN result; END IF;
    RAISE EXCEPTION 'This Trybe creation request is already used';
  END IF;
  INSERT INTO trybes (id, name, description, owner_id, kind, admission_mode)
    VALUES (result, trim(p_name), trim(COALESCE(p_description, '')), owner, 'member', p_admission_mode);
  INSERT INTO trybe_memberships (trybe_id, user_id) VALUES (result, owner);
  RETURN result;
END
$$;

CREATE FUNCTION public.my_trybe_groups()
RETURNS TABLE(id text, name text, description text, is_owner boolean)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public, pg_temp AS $$
  SELECT t.id, t.name, t.description, t.owner_id = auth.uid()
  FROM trybes t
  WHERE auth.uid() IS NOT NULL AND t.kind = 'member'
    AND (t.owner_id = auth.uid() OR EXISTS (SELECT 1 FROM trybe_memberships
      WHERE trybe_id = t.id AND user_id = auth.uid()))
  ORDER BY t.name, t.id
$$;

CREATE TABLE public.trybe_invitations (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  trybe_id text NOT NULL REFERENCES public.trybes(id) ON DELETE CASCADE,
  issuer_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  recipient_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  created_at timestamptz NOT NULL DEFAULT now(),
  expires_at timestamptz NOT NULL DEFAULT now() + interval '7 days',
  status text NOT NULL DEFAULT 'pending'
    CHECK (status IN ('pending', 'accepted', 'declined', 'revoked', 'expired')),
  decided_at timestamptz,
  CHECK (issuer_id <> recipient_id),
  CHECK ((status = 'pending') = (decided_at IS NULL))
);
CREATE UNIQUE INDEX trybe_invitation_one_pending
  ON public.trybe_invitations (trybe_id, recipient_id) WHERE status = 'pending';
CREATE INDEX trybe_invitation_recipient_inbox
  ON public.trybe_invitations (recipient_id, expires_at) WHERE status = 'pending';
CREATE INDEX trybe_invitation_issuer_rate
  ON public.trybe_invitations (issuer_id, created_at);
ALTER TABLE public.trybe_invitations ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.trybe_invitations FROM PUBLIC, anon, authenticated, service_role;

CREATE FUNCTION public.revoke_stale_trybe_invitations() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_temp AS $$
BEGIN
  PERFORM pg_advisory_xact_lock(hashtextextended('trybe-admission-mode:' || OLD.id, 0));
  UPDATE trybe_invitations SET status = 'revoked', decided_at = now()
    WHERE trybe_id = OLD.id AND status = 'pending';
  RETURN NEW;
END
$$;
CREATE TRIGGER trybe_invitations_revoke_on_access_change
  AFTER UPDATE OF admission_mode, owner_id, kind ON public.trybes FOR EACH ROW
  WHEN ((OLD.admission_mode, OLD.owner_id, OLD.kind) IS DISTINCT FROM
    (NEW.admission_mode, NEW.owner_id, NEW.kind))
  EXECUTE FUNCTION public.revoke_stale_trybe_invitations();

CREATE FUNCTION public.trybe_invitation_owner(p_trybe text) RETURNS boolean
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public, pg_temp AS $$
  SELECT auth.uid() IS NOT NULL AND account_can_act(auth.uid(), false)
    AND EXISTS (
      SELECT 1 FROM trybes WHERE id = p_trybe AND admission_mode = 'invitation'
        AND owner_id = auth.uid() AND kind = 'member'
    )
$$;

CREATE FUNCTION public.trybe_invitation_contact(p_issuer uuid, p_recipient uuid) RETURNS boolean
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public, pg_temp AS $$
  SELECT account_can_act(p_issuer, false) AND account_can_act(p_recipient, false)
    AND EXISTS (SELECT 1 FROM friendships WHERE user_id = p_issuer AND friend_id = p_recipient)
    AND EXISTS (SELECT 1 FROM friendships WHERE user_id = p_recipient AND friend_id = p_issuer)
    AND NOT EXISTS (
      SELECT 1 FROM message_controls WHERE blocked
        AND ((user_id = p_issuer AND other_id = p_recipient)
          OR (user_id = p_recipient AND other_id = p_issuer))
    )
$$;

CREATE FUNCTION public.issue_trybe_invitation(p_trybe text, p_recipient uuid) RETURNS uuid
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_temp AS $$
DECLARE issuer uuid := auth.uid();
        result uuid;
BEGIN
  IF issuer IS NULL OR p_recipient IS NULL OR issuer = p_recipient
  THEN RAISE EXCEPTION 'Trybe invitation unavailable'; END IF;
  PERFORM pg_advisory_xact_lock(hashtextextended('trybe-invitation-issuer:' || issuer, 0));
  PERFORM pg_advisory_xact_lock(hashtextextended('trybe-admission-mode:' || p_trybe, 0));
  IF NOT trybe_invitation_owner(p_trybe) OR NOT trybe_invitation_contact(issuer, p_recipient)
    OR EXISTS (SELECT 1 FROM trybe_memberships WHERE trybe_id = p_trybe AND user_id = p_recipient)
  THEN RAISE EXCEPTION 'Trybe invitation unavailable'; END IF;

  UPDATE trybe_invitations SET status = 'expired', decided_at = now()
    WHERE trybe_id = p_trybe AND recipient_id = p_recipient AND status = 'pending'
      AND expires_at <= now();
  SELECT id INTO result FROM trybe_invitations
    WHERE trybe_id = p_trybe AND recipient_id = p_recipient AND status = 'pending';
  IF result IS NOT NULL THEN RETURN result; END IF;

  IF (SELECT count(*) FROM trybe_invitations
      WHERE issuer_id = issuer AND created_at >= now() - interval '1 day') >= 20
  THEN RAISE EXCEPTION 'Daily Trybe invitation limit reached'; END IF;
  IF EXISTS (SELECT 1 FROM trybe_invitations
      WHERE trybe_id = p_trybe AND recipient_id = p_recipient AND status = 'declined'
        AND expires_at > now())
  THEN RAISE EXCEPTION 'Trybe invitation unavailable'; END IF;

  INSERT INTO trybe_invitations (trybe_id, issuer_id, recipient_id)
    VALUES (p_trybe, issuer, p_recipient) RETURNING id INTO result;
  RETURN result;
END
$$;

CREATE FUNCTION public.list_my_trybe_invitations()
RETURNS TABLE(id uuid, trybe_id text, trybe_name text, issuer_name text, expires_at timestamptz)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public, pg_temp AS $$
  SELECT i.id, i.trybe_id, t.name, p.name, i.expires_at
  FROM trybe_invitations i
  JOIN trybes t ON t.id = i.trybe_id AND t.owner_id = i.issuer_id
  JOIN profiles p ON p.id = i.issuer_id
  WHERE i.recipient_id = auth.uid() AND i.status = 'pending' AND i.expires_at > now()
    AND t.admission_mode = 'invitation' AND t.kind = 'member'
    AND trybe_invitation_contact(i.issuer_id, i.recipient_id)
  ORDER BY i.created_at DESC LIMIT 50
$$;

CREATE FUNCTION public.list_outgoing_trybe_invitations(p_trybe text)
RETURNS TABLE(id uuid, recipient_name text, expires_at timestamptz)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public, pg_temp AS $$
  SELECT i.id, p.name, i.expires_at
  FROM trybe_invitations i JOIN profiles p ON p.id = i.recipient_id
  WHERE i.trybe_id = p_trybe AND i.issuer_id = auth.uid()
    AND trybe_invitation_owner(p_trybe) AND i.status = 'pending' AND i.expires_at > now()
  ORDER BY i.created_at DESC LIMIT 50
$$;

CREATE FUNCTION public.decide_trybe_invitation(p_invitation uuid, p_accept boolean)
RETURNS text LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_temp AS $$
DECLARE invitation trybe_invitations%ROWTYPE;
        target text;
        recipient uuid := auth.uid();
        decision text := CASE WHEN p_accept THEN 'accepted' ELSE 'declined' END;
BEGIN
  IF recipient IS NULL OR p_accept IS NULL
  THEN RAISE EXCEPTION 'Trybe invitation unavailable'; END IF;
  SELECT trybe_id INTO target FROM trybe_invitations
    WHERE id = p_invitation AND recipient_id = recipient;
  IF NOT FOUND THEN RAISE EXCEPTION 'Trybe invitation unavailable'; END IF;
  PERFORM pg_advisory_xact_lock(hashtextextended('trybe-admission-mode:' || target, 0));
  SELECT * INTO invitation FROM trybe_invitations
    WHERE id = p_invitation AND recipient_id = recipient FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'Trybe invitation unavailable'; END IF;
  IF invitation.status = decision THEN RETURN decision; END IF;
  IF invitation.status <> 'pending' OR invitation.expires_at <= now()
    OR NOT EXISTS (
      SELECT 1 FROM trybes WHERE id = invitation.trybe_id AND kind = 'member'
        AND admission_mode = 'invitation' AND owner_id = invitation.issuer_id
    )
    OR NOT trybe_invitation_contact(invitation.issuer_id, recipient)
  THEN RAISE EXCEPTION 'Trybe invitation unavailable'; END IF;

  IF p_accept THEN
    INSERT INTO trybe_memberships (trybe_id, user_id)
      VALUES (invitation.trybe_id, recipient) ON CONFLICT DO NOTHING;
  END IF;
  UPDATE trybe_invitations SET status = decision, decided_at = now()
    WHERE id = p_invitation;
  RETURN decision;
END
$$;

CREATE FUNCTION public.revoke_trybe_invitation(p_invitation uuid) RETURNS text
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_temp AS $$
DECLARE target text;
        prior text;
BEGIN
  SELECT trybe_id INTO target FROM trybe_invitations
    WHERE id = p_invitation AND issuer_id = auth.uid();
  IF NOT FOUND THEN RAISE EXCEPTION 'Trybe invitation unavailable'; END IF;
  PERFORM pg_advisory_xact_lock(hashtextextended('trybe-admission-mode:' || target, 0));
  IF NOT trybe_invitation_owner(target) THEN RAISE EXCEPTION 'Trybe invitation unavailable'; END IF;
  SELECT status INTO prior FROM trybe_invitations WHERE id = p_invitation FOR UPDATE;
  IF prior = 'revoked' THEN RETURN prior; END IF;
  IF prior IS DISTINCT FROM 'pending' THEN RAISE EXCEPTION 'Trybe invitation unavailable'; END IF;
  UPDATE trybe_invitations SET status = 'revoked', decided_at = now() WHERE id = p_invitation;
  RETURN 'revoked';
END
$$;

REVOKE ALL ON FUNCTION public.trybe_invitation_owner(text),
  public.guard_trybe_ownership_limit(), public.create_member_trybe(text, text, text, uuid),
  public.my_trybe_groups(),
  public.revoke_stale_trybe_invitations(),
  public.trybe_invitation_contact(uuid, uuid), public.issue_trybe_invitation(text, uuid),
  public.list_my_trybe_invitations(), public.list_outgoing_trybe_invitations(text),
  public.decide_trybe_invitation(uuid, boolean), public.revoke_trybe_invitation(uuid)
  FROM PUBLIC, anon, authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.issue_trybe_invitation(text, uuid),
  public.create_member_trybe(text, text, text, uuid), public.my_trybe_groups(),
  public.list_my_trybe_invitations(), public.list_outgoing_trybe_invitations(text),
  public.decide_trybe_invitation(uuid, boolean), public.revoke_trybe_invitation(uuid)
  TO authenticated;

INSERT INTO public.launch_schema_versions(version) VALUES ('0088_trybe_invitations');
COMMIT;
