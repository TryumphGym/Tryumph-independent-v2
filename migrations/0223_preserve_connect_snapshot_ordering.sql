BEGIN;

CREATE OR REPLACE FUNCTION public.observe_stripe_state(
  p_scope text, p_id text, p_kind text, p_status text, p_observed_at timestamptz,
  p_amount integer DEFAULT NULL, p_currency text DEFAULT NULL, p_parent_id text DEFAULT NULL,
  p_trainer_id uuid DEFAULT NULL
)
RETURNS boolean LANGUAGE plpgsql SET search_path = ''
AS $$
BEGIN
  IF p_kind = 'account' THEN
    IF p_scope IS DISTINCT FROM p_id OR p_status IS NULL
      OR p_status NOT IN ('ready', 'restricted', 'deleted') THEN
      RAISE EXCEPTION 'Invalid Connect account observation';
    END IF;
    -- Serialize status writes against the active mapping. A read for a
    -- replaced account must never restore readiness on the new account.
    PERFORM 1 FROM public.trainer_accounts
    WHERE user_id = p_trainer_id AND stripe_account_id = p_id FOR UPDATE;
    IF NOT FOUND THEN RETURN false; END IF;
  END IF;

  INSERT INTO public.stripe_provider_state AS previous
    (scope, id, kind, status, amount, currency, parent_id, trainer_id, observed_at)
  VALUES (p_scope, p_id, p_kind, p_status, p_amount, p_currency, p_parent_id, p_trainer_id, p_observed_at)
  ON CONFLICT (scope, id) DO UPDATE SET
    status = excluded.status, amount = excluded.amount, currency = excluded.currency,
    parent_id = excluded.parent_id, trainer_id = excluded.trainer_id, observed_at = excluded.observed_at
  WHERE previous.kind = excluded.kind
    AND CASE WHEN p_kind = 'account' THEN previous.status <> 'deleted' AND (
      previous.observed_at < excluded.observed_at OR (
        previous.observed_at = excluded.observed_at AND (
          excluded.status = 'deleted'
          OR (excluded.status = 'restricted' AND previous.status = 'ready')
        )
      )
    ) ELSE previous.observed_at <= excluded.observed_at END;
  IF NOT FOUND THEN RETURN false; END IF;

  IF p_kind = 'account' THEN
    UPDATE public.trainer_accounts SET payouts_enabled = (p_status = 'ready')
    WHERE user_id = p_trainer_id AND stripe_account_id = p_id;
  END IF;
  RETURN true;
END;
$$;

REVOKE ALL ON FUNCTION public.observe_stripe_state(text,text,text,text,timestamptz,integer,text,text,uuid)
  FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.observe_stripe_state(text,text,text,text,timestamptz,integer,text,text,uuid)
  TO service_role;

COMMIT;
