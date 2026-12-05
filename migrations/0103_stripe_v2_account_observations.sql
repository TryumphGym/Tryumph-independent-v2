BEGIN;
SET LOCAL lock_timeout = '5s';

-- Candidate observations do not project into payout readiness during parity testing.
CREATE TABLE public.stripe_v2_account_observations (
  account_id text PRIMARY KEY CHECK (account_id ~ '^acct_[A-Za-z0-9]+$'),
  trainer_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  status text NOT NULL CHECK (status IN ('ready', 'restricted', 'deleted')),
  observed_at timestamptz NOT NULL CHECK (isfinite(observed_at))
);
ALTER TABLE public.stripe_v2_account_observations ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.stripe_v2_account_observations FROM PUBLIC, anon, authenticated;
GRANT SELECT, INSERT, UPDATE ON public.stripe_v2_account_observations TO service_role;

CREATE FUNCTION public.observe_stripe_v2_account(
  p_account_id text, p_trainer_id uuid, p_status text, p_observed_at timestamptz
) RETURNS boolean
LANGUAGE plpgsql SECURITY INVOKER SET search_path = '' AS $$
BEGIN
  IF p_observed_at IS NULL OR NOT isfinite(p_observed_at)
    OR p_observed_at > clock_timestamp() + interval '5 minutes' THEN
    RAISE EXCEPTION 'Invalid Stripe v2 observation timestamp';
  END IF;

  PERFORM 1 FROM public.trainer_accounts
  WHERE user_id = p_trainer_id AND stripe_account_id = p_account_id
  FOR SHARE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Stripe v2 account mapping changed';
  END IF;

  INSERT INTO public.stripe_v2_account_observations AS existing (
    account_id, trainer_id, status, observed_at
  )
  VALUES (p_account_id, p_trainer_id, p_status, p_observed_at)
  ON CONFLICT (account_id) DO UPDATE SET
    trainer_id = excluded.trainer_id,
    status = excluded.status,
    observed_at = excluded.observed_at
  WHERE existing.status <> 'deleted' AND (
    existing.observed_at < excluded.observed_at
    OR (existing.observed_at = excluded.observed_at AND (
      excluded.status = 'deleted'
      OR (excluded.status = 'restricted' AND existing.status = 'ready')
    ))
  );
  RETURN FOUND;
END
$$;

REVOKE ALL ON FUNCTION public.observe_stripe_v2_account(text, uuid, text, timestamptz)
  FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.observe_stripe_v2_account(text, uuid, text, timestamptz)
  TO service_role;

INSERT INTO public.launch_schema_versions(version) VALUES ('0103_stripe_v2_account_observations');
COMMIT;
