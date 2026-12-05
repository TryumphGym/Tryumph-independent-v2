BEGIN;

CREATE TABLE public.trybe_member_removals (
  trybe_id text NOT NULL REFERENCES public.trybes(id) ON DELETE CASCADE,
  user_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  removed_by uuid REFERENCES auth.users(id) ON DELETE SET NULL,
  removed_at timestamptz NOT NULL DEFAULT now(),
  rejoin_allowed_at timestamptz,
  request_reopen_available boolean NOT NULL DEFAULT false,
  PRIMARY KEY (trybe_id, user_id)
);
ALTER TABLE public.trybe_member_removals ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.trybe_member_removals FROM PUBLIC, anon, authenticated, service_role;

CREATE FUNCTION public.owns_trybe_member_roster(p_trybe text) RETURNS boolean
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public, pg_temp AS $$
  SELECT auth.uid() IS NOT NULL AND account_can_act(auth.uid(), true)
    AND p_trybe NOT LIKE 'coach-%'
    AND p_trybe NOT IN ('all', 'discover', 'official', 'announcements',
      'g-postpartum', 'g-lowimpact', 'g-beginner', 'g-parents')
    AND EXISTS (SELECT 1 FROM trybes WHERE id = p_trybe
      AND owner_id = auth.uid() AND kind = 'member')
$$;

CREATE FUNCTION public.list_my_trybe_member_roster(p_trybe text, p_after uuid DEFAULT NULL)
RETURNS TABLE(user_id uuid, display_name text, changed_at timestamptz, removed boolean)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public, pg_temp AS $$
  SELECT r.user_id, p.name, r.changed_at, r.removed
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

CREATE FUNCTION public.guard_removed_trybe_membership() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_temp AS $$
DECLARE affected_user uuid;
BEGIN
  -- Existing coach, official and built-in Trybe flows do not use this hold.
  IF NOT EXISTS (SELECT 1 FROM trybes WHERE id = NEW.trybe_id AND kind = 'member')
    OR NEW.trybe_id LIKE 'coach-%'
    OR NEW.trybe_id IN ('all', 'discover', 'official', 'announcements',
      'g-postpartum', 'g-lowimpact', 'g-beginner', 'g-parents')
  THEN RETURN NEW; END IF;

  IF TG_TABLE_NAME = 'trybe_memberships' THEN affected_user := NEW.user_id;
  ELSIF TG_TABLE_NAME = 'trybe_join_requests' THEN affected_user := NEW.applicant_id;
  ELSE affected_user := NEW.recipient_id;
  END IF;
  PERFORM pg_advisory_xact_lock(hashtextextended('trybe-admission-mode:' || NEW.trybe_id, 0));
  IF EXISTS (SELECT 1 FROM trybe_member_removals
      WHERE trybe_id = NEW.trybe_id AND user_id = affected_user AND rejoin_allowed_at IS NULL)
  THEN RAISE EXCEPTION 'Trybe membership is unavailable'; END IF;
  RETURN NEW;
END
$$;
CREATE TRIGGER trybe_removed_member_join_guard BEFORE INSERT ON public.trybe_memberships
  FOR EACH ROW EXECUTE FUNCTION public.guard_removed_trybe_membership();
CREATE TRIGGER trybe_removed_member_request_guard BEFORE INSERT ON public.trybe_join_requests
  FOR EACH ROW EXECUTE FUNCTION public.guard_removed_trybe_membership();
CREATE TRIGGER trybe_removed_member_invitation_guard BEFORE INSERT ON public.trybe_invitations
  FOR EACH ROW EXECUTE FUNCTION public.guard_removed_trybe_membership();

CREATE FUNCTION public.set_trybe_member_removal(p_trybe text, p_member uuid, p_remove boolean)
RETURNS boolean LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_temp AS $$
DECLARE actor uuid := auth.uid();
        previous trybe_member_removals%ROWTYPE;
BEGIN
  IF actor IS NULL OR p_member IS NULL OR p_member = actor OR p_remove IS NULL OR p_trybe IS NULL
  THEN RAISE EXCEPTION 'Trybe member unavailable'; END IF;
  PERFORM pg_advisory_xact_lock(hashtextextended('trybe-admission-mode:' || p_trybe, 0));
  IF NOT COALESCE(owns_trybe_member_roster(p_trybe), false)
  THEN RAISE EXCEPTION 'Only this Trybe owner can manage its members'; END IF;

  SELECT * INTO previous FROM trybe_member_removals
    WHERE trybe_id = p_trybe AND user_id = p_member FOR UPDATE;
  IF p_remove THEN
    IF FOUND AND previous.rejoin_allowed_at IS NULL THEN RETURN true; END IF;
    DELETE FROM trybe_memberships WHERE trybe_id = p_trybe AND user_id = p_member;
    IF NOT FOUND THEN RAISE EXCEPTION 'Trybe member unavailable'; END IF;
    INSERT INTO trybe_member_removals (trybe_id, user_id, removed_by)
      VALUES (p_trybe, p_member, actor)
    ON CONFLICT (trybe_id, user_id) DO UPDATE
      SET removed_by = EXCLUDED.removed_by, removed_at = EXCLUDED.removed_at,
        rejoin_allowed_at = NULL, request_reopen_available = false;
    UPDATE trybe_invitations SET status = 'revoked', decided_at = now()
      WHERE trybe_id = p_trybe AND recipient_id = p_member AND status = 'pending';
    UPDATE trybe_join_requests SET decision = 'denied', reviewer_id = actor, reviewed_at = now()
      WHERE trybe_id = p_trybe AND applicant_id = p_member AND decision IS NULL;
  ELSE
    IF NOT FOUND THEN RAISE EXCEPTION 'Trybe member unavailable'; END IF;
    IF previous.rejoin_allowed_at IS NOT NULL THEN RETURN false; END IF;
    UPDATE trybe_member_removals SET rejoin_allowed_at = now(), request_reopen_available = true
      WHERE trybe_id = p_trybe AND user_id = p_member;
  END IF;

  INSERT INTO moderation_actions (actor_id, target_type, target_id, action, note)
    VALUES (actor, 'trybe_member', p_member::text,
      CASE WHEN p_remove THEN 'removed' ELSE 'rejoin_allowed' END, p_trybe);
  RETURN p_remove;
END
$$;

CREATE OR REPLACE FUNCTION public.trybe_join_state(p_trybe text)
RETURNS TABLE(mode text, status text, can_review boolean)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public, pg_temp AS $$
  WITH group_mode AS (
    SELECT CASE WHEN p_trybe = 'g-postpartum' THEN 'approval'
      ELSE COALESCE(
        (SELECT admission_mode FROM trybes WHERE id = p_trybe),
        CASE WHEN trybe_allows_direct_join(p_trybe) THEN 'public' END
      )
    END AS mode
  )
  SELECT g.mode, CASE WHEN h.user_id IS NOT NULL AND h.rejoin_allowed_at IS NULL THEN 'removed'
    WHEN can_see_trybe(p_trybe) THEN 'joined'
    WHEN h.request_reopen_available AND r.reviewed_at IS NOT NULL THEN NULL
    ELSE COALESCE(r.decision, CASE WHEN r.applicant_id IS NOT NULL THEN 'pending' END)
    END AS status,
    g.mode = 'approval' AND can_review_trybe_join_requests(p_trybe)
  FROM group_mode g
  LEFT JOIN trybe_join_requests r ON r.trybe_id = p_trybe AND r.applicant_id = auth.uid()
  LEFT JOIN trybe_member_removals h ON h.trybe_id = p_trybe AND h.user_id = auth.uid()
  WHERE auth.uid() IS NOT NULL AND g.mode IS NOT NULL
    AND (g.mode <> 'invitation' OR can_see_trybe(p_trybe) OR can_review_trybe_join_requests(p_trybe))
$$;

CREATE OR REPLACE FUNCTION public.request_trybe_join(p_trybe text) RETURNS text
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_temp AS $$
DECLARE member_id uuid := auth.uid();
BEGIN
  IF member_id IS NULL OR NOT account_can_act(member_id, false)
  THEN RAISE EXCEPTION 'This Trybe does not accept membership requests'; END IF;
  PERFORM pg_advisory_xact_lock(hashtextextended('trybe-admission-mode:' || p_trybe, 0));
  IF NOT EXISTS (SELECT 1 FROM trybe_join_state(p_trybe) WHERE mode = 'approval' AND status IS DISTINCT FROM 'removed')
  THEN RAISE EXCEPTION 'This Trybe does not accept membership requests'; END IF;
  IF can_see_trybe(p_trybe) THEN RETURN 'joined'; END IF;

  INSERT INTO trybe_join_requests (trybe_id, applicant_id)
    VALUES (p_trybe, member_id)
  ON CONFLICT (trybe_id, applicant_id) DO UPDATE
    SET requested_at = now(), decision = NULL, reviewed_at = NULL, reviewer_id = NULL
    WHERE EXISTS (SELECT 1 FROM trybe_member_removals h
      WHERE h.trybe_id = p_trybe AND h.user_id = member_id
        AND h.request_reopen_available);
  UPDATE trybe_member_removals SET request_reopen_available = false
    WHERE trybe_id = p_trybe AND user_id = member_id AND request_reopen_available;
  RETURN (SELECT COALESCE(decision, 'pending') FROM trybe_join_requests
    WHERE trybe_id = p_trybe AND applicant_id = member_id);
END
$$;

CREATE OR REPLACE FUNCTION public.decide_trybe_invitation(p_invitation uuid, p_accept boolean)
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
  IF invitation.status = decision THEN
    IF p_accept AND NOT EXISTS (SELECT 1 FROM trybe_memberships
        WHERE trybe_id = invitation.trybe_id AND user_id = recipient)
    THEN RAISE EXCEPTION 'Trybe invitation unavailable'; END IF;
    RETURN decision;
  END IF;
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

REVOKE ALL ON FUNCTION public.owns_trybe_member_roster(text),
  public.list_my_trybe_member_roster(text, uuid), public.guard_removed_trybe_membership(),
  public.set_trybe_member_removal(text, uuid, boolean)
  FROM PUBLIC, anon, authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.list_my_trybe_member_roster(text, uuid),
  public.set_trybe_member_removal(text, uuid, boolean) TO authenticated;

INSERT INTO public.launch_schema_versions(version) VALUES ('0091_trybe_member_removal');
COMMIT;
