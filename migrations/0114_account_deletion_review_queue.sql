BEGIN;
SET LOCAL lock_timeout = '5s';

-- The minimized review receipt survives removal of the account-to-case link.
CREATE TABLE public.account_deletion_cases (
  case_id uuid PRIMARY KEY,
  requested_at timestamptz NOT NULL,
  review_state text NOT NULL DEFAULT 'received'
    CHECK (review_state IN ('received', 'reviewing', 'on_hold')),
  hold_reason text CHECK (hold_reason IN ('identity', 'retention', 'shared_content', 'financial')),
  review_revision integer NOT NULL DEFAULT 0 CHECK (review_revision >= 0),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CHECK ((review_state = 'on_hold') = (hold_reason IS NOT NULL))
);
CREATE INDEX account_deletion_case_queue
  ON public.account_deletion_cases (review_state, requested_at, case_id);

CREATE TABLE public.account_deletion_case_events (
  case_id uuid NOT NULL REFERENCES public.account_deletion_cases(case_id) ON DELETE RESTRICT,
  review_revision integer NOT NULL CHECK (review_revision > 0),
  actor_id uuid NOT NULL,
  from_state text NOT NULL,
  to_state text NOT NULL,
  hold_reason text,
  recorded_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (case_id, review_revision)
);

ALTER TABLE public.account_deletion_cases ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.account_deletion_case_events ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.account_deletion_cases, public.account_deletion_case_events
  FROM PUBLIC, anon, authenticated;
GRANT SELECT, UPDATE ON public.account_deletion_cases TO service_role;
GRANT SELECT, INSERT ON public.account_deletion_case_events TO service_role;

ALTER TABLE public.account_deletion_requests
  ADD COLUMN case_id uuid NOT NULL DEFAULT gen_random_uuid(),
  ADD CONSTRAINT account_deletion_requests_case_unique UNIQUE (case_id);

INSERT INTO public.account_deletion_cases (case_id, requested_at)
SELECT case_id, requested_at FROM public.account_deletion_requests;

ALTER TABLE public.account_deletion_requests ADD CONSTRAINT account_deletion_requests_case_fkey
  FOREIGN KEY (case_id) REFERENCES public.account_deletion_cases(case_id)
  DEFERRABLE INITIALLY DEFERRED;

CREATE FUNCTION tryumph_internal.open_account_deletion_case()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
BEGIN
  INSERT INTO public.account_deletion_cases (case_id, requested_at)
  VALUES (NEW.case_id, NEW.requested_at);
  RETURN NEW;
END
$$;
REVOKE ALL ON FUNCTION tryumph_internal.open_account_deletion_case()
  FROM PUBLIC, anon, authenticated;
CREATE TRIGGER open_account_deletion_case
  AFTER INSERT ON public.account_deletion_requests
  FOR EACH ROW EXECUTE FUNCTION tryumph_internal.open_account_deletion_case();

CREATE FUNCTION tryumph_internal.my_account_deletion_case()
RETURNS TABLE (case_id uuid, requested_at timestamptz, review_state text)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = '' AS $$
  SELECT c.case_id, c.requested_at, c.review_state
  FROM public.account_deletion_requests r
  JOIN public.account_deletion_cases c ON c.case_id = r.case_id
  WHERE r.account_id = (SELECT auth.uid())
$$;

CREATE FUNCTION public.my_account_deletion_case()
RETURNS TABLE (case_id uuid, requested_at timestamptz, review_state text)
LANGUAGE sql STABLE SECURITY INVOKER SET search_path = '' AS $$
  SELECT * FROM tryumph_internal.my_account_deletion_case()
$$;

REVOKE ALL ON FUNCTION tryumph_internal.my_account_deletion_case(),
  public.my_account_deletion_case() FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION tryumph_internal.my_account_deletion_case(),
  public.my_account_deletion_case() TO authenticated;

CREATE FUNCTION public.review_account_deletion_case(
  p_actor uuid, p_case_id uuid, p_expected_revision integer, p_state text,
  p_hold_reason text DEFAULT NULL
) RETURNS integer LANGUAGE plpgsql SECURITY INVOKER SET search_path = '' AS $$
DECLARE current_case public.account_deletion_cases%ROWTYPE;
BEGIN
  IF p_actor IS NULL OR NOT public.has_role(p_actor, 'admin') THEN
    RAISE EXCEPTION 'Authorized review operator required' USING ERRCODE = '42501';
  END IF;
  IF p_case_id IS NULL OR p_expected_revision IS NULL OR p_expected_revision < 0
    OR p_state IS NULL OR p_state NOT IN ('reviewing', 'on_hold')
    OR (
      p_state = 'on_hold' AND (p_hold_reason IS NULL OR p_hold_reason NOT IN (
        'identity', 'retention', 'shared_content', 'financial'
      ))
    )
    OR (p_state = 'reviewing' AND p_hold_reason IS NOT NULL)
  THEN
    RAISE EXCEPTION 'Invalid account deletion review action';
  END IF;

  SELECT * INTO current_case FROM public.account_deletion_cases
  WHERE case_id = p_case_id FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Unknown account deletion case';
  END IF;
  IF current_case.review_state = p_state
    AND current_case.hold_reason IS NOT DISTINCT FROM p_hold_reason THEN
    RETURN current_case.review_revision;
  END IF;
  IF current_case.review_revision <> p_expected_revision THEN
    RAISE EXCEPTION 'Account deletion case changed; refresh before reviewing';
  END IF;

  UPDATE public.account_deletion_cases SET
    review_state = p_state,
    hold_reason = p_hold_reason,
    review_revision = current_case.review_revision + 1,
    updated_at = now()
  WHERE case_id = p_case_id;

  INSERT INTO public.account_deletion_case_events (
    case_id, review_revision, actor_id, from_state, to_state, hold_reason
  ) VALUES (
    p_case_id, current_case.review_revision + 1, p_actor,
    current_case.review_state, p_state, p_hold_reason
  );

  RETURN current_case.review_revision + 1;
END
$$;

REVOKE ALL ON FUNCTION public.review_account_deletion_case(uuid, uuid, integer, text, text)
  FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.review_account_deletion_case(uuid, uuid, integer, text, text)
  TO service_role;

INSERT INTO public.launch_schema_versions(version) VALUES ('0114_account_deletion_review_queue');
COMMIT;
