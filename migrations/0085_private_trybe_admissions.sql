BEGIN;

ALTER TABLE public.trybes
  ADD COLUMN admission_mode text NOT NULL DEFAULT 'public'
  CHECK (admission_mode IN ('public', 'approval', 'invitation'));

CREATE TABLE public.trybe_join_requests (
  trybe_id text NOT NULL,
  applicant_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  requested_at timestamptz NOT NULL DEFAULT now(),
  decision text CHECK (decision IN ('approved', 'denied')),
  reviewer_id uuid REFERENCES auth.users(id) ON DELETE SET NULL,
  reviewed_at timestamptz,
  PRIMARY KEY (trybe_id, applicant_id),
  CHECK ((decision IS NULL) = (reviewed_at IS NULL))
);
CREATE INDEX trybe_join_pending_by_group ON public.trybe_join_requests (trybe_id, requested_at)
  WHERE decision IS NULL;
ALTER TABLE public.trybe_join_requests ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.trybe_join_requests FROM PUBLIC, anon, authenticated;

CREATE FUNCTION public.trybe_allows_direct_join(p_trybe text) RETURNS boolean
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public, pg_temp AS $$
  SELECT p_trybe <> 'g-postpartum'
    AND (
      (joinable_trybe(p_trybe) AND NOT EXISTS (
        SELECT 1 FROM trybes WHERE id = p_trybe AND admission_mode <> 'public'
      ))
      OR (p_trybe NOT LIKE 'coach-%' AND p_trybe NOT IN ('all', 'discover', 'official', 'announcements')
        AND EXISTS (SELECT 1 FROM trybes
          WHERE id = p_trybe AND kind = 'member' AND admission_mode = 'public'))
    )
$$;

CREATE POLICY trybe_admission_join_guard ON public.trybe_memberships
  AS RESTRICTIVE FOR INSERT TO authenticated
  WITH CHECK (public.trybe_allows_direct_join(trybe_id));

CREATE OR REPLACE FUNCTION public.can_see_trybe(_trybe text) RETURNS boolean
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public, pg_temp AS $$
  SELECT auth.uid() IS NOT NULL AND (
    EXISTS (SELECT 1 FROM trybe_memberships WHERE user_id = auth.uid() AND trybe_id = _trybe)
    OR (_trybe = 'coach-' || auth.uid()::text AND EXISTS (
      SELECT 1 FROM profiles WHERE id = auth.uid() AND role = 'trainer'))
    OR (_trybe <> 'g-postpartum' AND EXISTS (
      SELECT 1 FROM trybes WHERE id = _trybe AND owner_id = auth.uid() AND kind = 'member'))
  )
$$;
CREATE POLICY trybe_invitation_discovery_guard ON public.trybes
  AS RESTRICTIVE FOR SELECT TO anon, authenticated
  USING (admission_mode <> 'invitation' OR owner_id = (SELECT auth.uid())
    OR public.can_see_trybe(id) OR public.has_role((SELECT auth.uid()), 'admin'));

-- A restricted group never publishes a public post, including through server functions.
-- Historical rows are checked before enabling the new admission policy.
DO $$ BEGIN
  IF EXISTS (SELECT 1 FROM public.posts WHERE trybe = 'g-postpartum' AND visibility = 'public')
  THEN RAISE EXCEPTION 'Resolve public posts in the restricted Trybe before enabling admissions';
  END IF;
END $$;

CREATE FUNCTION public.guard_restricted_trybe_post() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_temp AS $$
BEGIN
  IF NEW.visibility = 'public' THEN
    PERFORM pg_advisory_xact_lock(hashtextextended('trybe-admission-mode:' || NEW.trybe, 0));
    IF NEW.trybe = 'g-postpartum' OR EXISTS (
      SELECT 1 FROM trybes WHERE id = NEW.trybe AND admission_mode <> 'public'
    ) THEN
      RAISE EXCEPTION 'A restricted Trybe cannot publish public posts';
    END IF;
  END IF;
  RETURN NEW;
END
$$;
CREATE TRIGGER trybe_restricted_post_visibility BEFORE INSERT OR UPDATE OF visibility, trybe
  ON public.posts FOR EACH ROW EXECUTE FUNCTION public.guard_restricted_trybe_post();

CREATE FUNCTION public.guard_trybe_admission_mode() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_temp AS $$
BEGIN
  PERFORM pg_advisory_xact_lock(hashtextextended('trybe-admission-mode:' || NEW.id, 0));
  IF NEW.admission_mode <> 'public' THEN
    IF EXISTS (SELECT 1 FROM posts WHERE trybe = NEW.id AND visibility = 'public') THEN
      RAISE EXCEPTION 'Make existing posts private before restricting this Trybe';
    END IF;
  END IF;
  RETURN NEW;
END
$$;
CREATE TRIGGER trybe_admission_mode_guard BEFORE INSERT OR UPDATE OF admission_mode
  ON public.trybes FOR EACH ROW EXECUTE FUNCTION public.guard_trybe_admission_mode();

CREATE FUNCTION public.can_review_trybe_join_requests(p_trybe text) RETURNS boolean
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public, pg_temp AS $$
  SELECT auth.uid() IS NOT NULL AND account_can_act(auth.uid(), false)
    AND (has_role(auth.uid(), 'admin') OR (p_trybe <> 'g-postpartum' AND EXISTS (
      SELECT 1 FROM trybes WHERE id = p_trybe AND owner_id = auth.uid() AND kind = 'member'
    )))
$$;

CREATE FUNCTION public.trybe_join_state(p_trybe text)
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
  SELECT g.mode, CASE WHEN can_see_trybe(p_trybe) THEN 'joined'
    ELSE COALESCE(r.decision, CASE WHEN r.applicant_id IS NOT NULL THEN 'pending' END)
    END AS status,
    g.mode = 'approval' AND can_review_trybe_join_requests(p_trybe)
  FROM group_mode g
  LEFT JOIN trybe_join_requests r ON r.trybe_id = p_trybe AND r.applicant_id = auth.uid()
  WHERE auth.uid() IS NOT NULL AND g.mode IS NOT NULL
    AND (g.mode <> 'invitation' OR can_see_trybe(p_trybe) OR can_review_trybe_join_requests(p_trybe))
$$;

CREATE FUNCTION public.request_trybe_join(p_trybe text) RETURNS text
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_temp AS $$
DECLARE member_id uuid := auth.uid();
BEGIN
  IF member_id IS NULL OR NOT account_can_act(member_id, false)
  THEN RAISE EXCEPTION 'This Trybe does not accept membership requests'; END IF;
  PERFORM pg_advisory_xact_lock(hashtextextended('trybe-admission-mode:' || p_trybe, 0));
  IF NOT EXISTS (SELECT 1 FROM trybe_join_state(p_trybe) WHERE mode = 'approval')
  THEN RAISE EXCEPTION 'This Trybe does not accept membership requests'; END IF;
  IF can_see_trybe(p_trybe) THEN RETURN 'joined'; END IF;

  INSERT INTO trybe_join_requests (trybe_id, applicant_id)
    VALUES (p_trybe, member_id) ON CONFLICT DO NOTHING;
  RETURN (SELECT COALESCE(decision, 'pending') FROM trybe_join_requests
    WHERE trybe_id = p_trybe AND applicant_id = member_id);
END
$$;

CREATE FUNCTION public.list_trybe_join_requests(p_trybe text)
RETURNS TABLE(applicant_id uuid, applicant_name text, requested_at timestamptz)
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = public, pg_temp AS $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM trybe_join_state(p_trybe) WHERE can_review)
  THEN RAISE EXCEPTION 'Only an authorized reviewer can read these requests'; END IF;
  RETURN QUERY SELECT r.applicant_id, p.name, r.requested_at
    FROM trybe_join_requests r JOIN profiles p ON p.id = r.applicant_id
    WHERE r.trybe_id = p_trybe AND r.decision IS NULL
    ORDER BY r.requested_at, r.applicant_id LIMIT 50;
END
$$;

CREATE FUNCTION public.review_trybe_join_request(p_trybe text, p_applicant uuid, p_approve boolean)
RETURNS text LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_temp AS $$
DECLARE wanted text := CASE WHEN p_approve THEN 'approved' ELSE 'denied' END;
        previous text;
BEGIN
  IF auth.uid() IS NULL OR p_applicant IS NULL OR p_applicant = auth.uid() OR p_approve IS NULL
  THEN RAISE EXCEPTION 'Only an authorized reviewer can decide another member request'; END IF;
  PERFORM pg_advisory_xact_lock(hashtextextended('trybe-admission-mode:' || p_trybe, 0));
  IF NOT EXISTS (SELECT 1 FROM trybe_join_state(p_trybe) WHERE can_review)
  THEN RAISE EXCEPTION 'Only an authorized reviewer can decide another member request'; END IF;
  SELECT decision INTO previous FROM trybe_join_requests
    WHERE trybe_id = p_trybe AND applicant_id = p_applicant FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'Membership request not found'; END IF;
  IF previous = wanted THEN RETURN wanted; END IF;
  IF previous IS NOT NULL THEN RAISE EXCEPTION 'Membership request already decided'; END IF;

  IF p_approve THEN
    IF NOT account_can_act(p_applicant, false) THEN
      RAISE EXCEPTION 'Member account is ineligible';
    END IF;
    INSERT INTO trybe_memberships (trybe_id, user_id)
      VALUES (p_trybe, p_applicant) ON CONFLICT DO NOTHING;
  END IF;

  UPDATE trybe_join_requests SET decision = wanted, reviewed_at = now(), reviewer_id = auth.uid()
    WHERE trybe_id = p_trybe AND applicant_id = p_applicant;
  RETURN wanted;
END
$$;

REVOKE ALL ON FUNCTION
  public.trybe_allows_direct_join(text), public.guard_restricted_trybe_post(),
  public.guard_trybe_admission_mode(), public.can_review_trybe_join_requests(text),
  public.trybe_join_state(text), public.request_trybe_join(text),
  public.list_trybe_join_requests(text), public.review_trybe_join_request(text, uuid, boolean)
  FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION
  public.trybe_allows_direct_join(text), public.trybe_join_state(text), public.request_trybe_join(text),
  public.list_trybe_join_requests(text), public.review_trybe_join_request(text, uuid, boolean)
  TO authenticated;

INSERT INTO public.launch_schema_versions(version) VALUES ('0085_private_trybe_admissions');
COMMIT;
