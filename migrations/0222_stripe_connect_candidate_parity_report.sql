BEGIN;

-- Keep the candidate journal separate from payout routing and financial records.
-- Aggregate only observations that still match the current trainer mapping.
CREATE FUNCTION public.stripe_connect_candidate_parity()
RETURNS TABLE (
  snapshot_payout_ready boolean,
  candidate_state text,
  trainer_count bigint,
  last_observed_at timestamptz
)
LANGUAGE sql STABLE SECURITY INVOKER SET search_path = ''
AS $$
  SELECT accounts.payouts_enabled,
    coalesce(observations.status, 'unobserved'),
    count(*),
    max(observations.observed_at)
  FROM public.trainer_accounts AS accounts
  LEFT JOIN public.stripe_v2_account_observations AS observations
    ON observations.account_id = accounts.stripe_account_id
    AND observations.trainer_id = accounts.user_id
  WHERE accounts.stripe_account_id IS NOT NULL
  GROUP BY accounts.payouts_enabled, coalesce(observations.status, 'unobserved')
  ORDER BY accounts.payouts_enabled DESC, coalesce(observations.status, 'unobserved')
$$;

REVOKE ALL ON FUNCTION public.stripe_connect_candidate_parity() FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.stripe_connect_candidate_parity() TO service_role;

COMMIT;
