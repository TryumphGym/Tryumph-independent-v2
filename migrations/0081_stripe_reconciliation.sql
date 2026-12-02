BEGIN;

-- Keep provider delivery and bank settlement separate from the revenue ledgers.
CREATE TABLE public.stripe_event_processing (
  id text PRIMARY KEY,
  completed_at timestamptz,
  lease_until timestamptz NOT NULL
);

CREATE TABLE public.stripe_reconciliation_cursors (
  scope text PRIMARY KEY,
  since_epoch integer NOT NULL,
  until_epoch integer NOT NULL,
  after_id text
);

CREATE TABLE public.stripe_provider_state (
  scope text NOT NULL,
  id text NOT NULL,
  kind text NOT NULL CHECK (kind IN ('account','payout','transfer','refund','checkout','balance','invoice')),
  status text NOT NULL,
  amount integer,
  currency text,
  parent_id text,
  trainer_id uuid REFERENCES auth.users(id),
  observed_at timestamptz NOT NULL,
  PRIMARY KEY (scope,id)
);
CREATE INDEX stripe_provider_trainer_kind ON public.stripe_provider_state(trainer_id,kind);

CREATE TABLE public.stripe_refund_operations (
  operation_key text PRIMARY KEY,
  intent_id text NOT NULL,
  target_cents integer NOT NULL CHECK (target_cents >= 0),
  provider_id text,
  attempt_key text NOT NULL,
  attempt_cents integer CHECK (attempt_cents > 0),
  started_at timestamptz NOT NULL DEFAULT now()
);

ALTER TABLE public.stripe_event_processing ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.stripe_reconciliation_cursors ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.stripe_provider_state ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.stripe_refund_operations ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.stripe_event_processing,public.stripe_reconciliation_cursors,public.stripe_provider_state,
  public.stripe_refund_operations FROM PUBLIC,anon,authenticated;
GRANT ALL ON public.stripe_event_processing,public.stripe_reconciliation_cursors,public.stripe_provider_state,
  public.stripe_refund_operations TO service_role;

CREATE FUNCTION public.claim_stripe_event(p_id text) RETURNS text
LANGUAGE plpgsql SET search_path=public,pg_temp AS $$
DECLARE claim_until timestamptz := clock_timestamp()+interval '90 seconds';
BEGIN
  INSERT INTO stripe_event_processing(id,lease_until) VALUES(p_id,claim_until)
  ON CONFLICT(id) DO UPDATE SET lease_until=excluded.lease_until
    WHERE stripe_event_processing.completed_at IS NULL AND stripe_event_processing.lease_until<=clock_timestamp();
  IF FOUND THEN RETURN claim_until::text; END IF;
  IF EXISTS(SELECT 1 FROM stripe_event_processing WHERE id=p_id AND completed_at IS NOT NULL) THEN RETURN 'done'; END IF;
  RETURN 'busy';
END $$;
REVOKE ALL ON FUNCTION public.claim_stripe_event(text) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.claim_stripe_event(text) TO service_role;

CREATE FUNCTION public.observe_stripe_state(
  p_scope text,p_id text,p_kind text,p_status text,p_observed_at timestamptz,
  p_amount integer DEFAULT NULL,p_currency text DEFAULT NULL,p_parent_id text DEFAULT NULL,
  p_trainer_id uuid DEFAULT NULL
) RETURNS boolean LANGUAGE plpgsql SET search_path=public,pg_temp AS $$
BEGIN
  INSERT INTO stripe_provider_state(scope,id,kind,status,amount,currency,parent_id,trainer_id,observed_at)
  VALUES(p_scope,p_id,p_kind,p_status,p_amount,p_currency,p_parent_id,p_trainer_id,p_observed_at)
  ON CONFLICT(scope,id) DO UPDATE SET status=excluded.status,amount=excluded.amount,currency=excluded.currency,
    parent_id=excluded.parent_id,trainer_id=excluded.trainer_id,observed_at=excluded.observed_at
    WHERE stripe_provider_state.observed_at<=excluded.observed_at;
  IF NOT FOUND THEN RETURN false; END IF;
  IF p_kind='account' THEN
    UPDATE trainer_accounts SET payouts_enabled=(p_status='ready')
    WHERE user_id=p_trainer_id AND stripe_account_id=p_id;
  END IF;
  RETURN true;
END $$;
REVOKE ALL ON FUNCTION public.observe_stripe_state(text,text,text,text,timestamptz,integer,text,text,uuid)
  FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.observe_stripe_state(text,text,text,text,timestamptz,integer,text,text,uuid)
  TO service_role;

-- A legacy in-flight operation predating this column is treated as ambiguous once its lease expires.
ALTER TABLE public.trainer_earnings ADD COLUMN operation_started_at timestamptz;
DO $$
DECLARE def text;
BEGIN
  SELECT pg_get_functiondef('public.claim_earning_operation(uuid)'::regprocedure) INTO def;
  def := replace(def, 'IF e.operation_lease_until>now() THEN RETURN; END IF;',
    'IF e.operation_lease_until>now() THEN RETURN; END IF;
     IF e.operation_started_at IS NULL OR e.operation_started_at<now()-interval ''23 hours'' THEN
       RAISE EXCEPTION ''Ambiguous transfer requires provider reconciliation'';
     END IF;');
  def := replace(def, 'operation_key=''earning:', 'operation_started_at=now(),operation_key=''earning:');
  EXECUTE def;
END $$;

CREATE FUNCTION public.stripe_trainer_financial_summary(p_trainer uuid)
RETURNS jsonb LANGUAGE sql STABLE SET search_path=public,pg_temp AS $$
 WITH account AS (
   SELECT stripe_account_id,payouts_enabled,slug FROM trainer_accounts WHERE user_id=p_trainer
 ), earnings AS (
   SELECT greatest(e.payout_cents-e.reversal_target_cents,0) payable,
          CASE WHEN e.transfer_id IS NULL THEN 0 ELSE greatest(e.payout_cents-e.withheld_cents-e.transfer_reversed_cents,0) END recorded,
          e.fulfillment_pending OR e.operation_key IS NOT NULL OR e.status<>'pending' held
   FROM trainer_earnings e
   WHERE e.trainer_slug=p_trainer::text OR e.trainer_slug=(SELECT slug FROM account)
   UNION ALL
   SELECT CASE WHEN p.refund_pending OR EXISTS(SELECT 1 FROM program_disputes d WHERE d.order_id=p.id AND d.status IN ('open','lost')) THEN 0
            ELSE floor(greatest(p.price_cents-p.refunded_cents-coalesce(p.fee_cents,0),0)::numeric*(10000-p.commission_bps)/10000)::int END,
          transfers.recorded,transfers.held
   FROM program_orders p
   CROSS JOIN LATERAL (
     SELECT coalesce(sum(CASE WHEN o.provider_id IS NOT NULL THEN CASE WHEN o.kind='transfer' THEN o.amount ELSE -o.amount END ELSE 0 END),0) recorded,
            coalesce(bool_or(o.provider_id IS NULL),false) held
     FROM program_payout_operations o WHERE o.order_id=p.id
   ) transfers WHERE p.trainer_id=p_trainer AND p.paid_at IS NOT NULL
   UNION ALL
   SELECT CASE WHEN r.refund_pending OR NOT r.fulfillable OR EXISTS(SELECT 1 FROM creator_disputes d WHERE d.order_id=r.id AND d.status IN ('open','lost')) THEN 0
            ELSE floor(greatest(r.price_cents-r.refunded_cents-r.fee_cents,0)::numeric*(10000-r.commission_bps)/10000)::int END,
          transfers.recorded,transfers.held
   FROM creator_receipts r
   CROSS JOIN LATERAL (
     SELECT coalesce(sum(CASE WHEN o.provider_id IS NOT NULL THEN CASE WHEN o.kind='transfer' THEN o.amount ELSE -o.amount END ELSE 0 END),0) recorded,
            coalesce(bool_or(o.provider_id IS NULL),false) held
     FROM creator_transfer_operations o WHERE o.order_id=r.id
   ) transfers WHERE r.trainer_id=p_trainer
 ), readiness AS (
   SELECT coalesce((SELECT payouts_enabled FROM account),false)
      AND NOT EXISTS(SELECT 1 FROM stripe_provider_state WHERE kind='transfer'
        AND trainer_id=p_trainer AND status IN ('unmatched','manual_reversal_review')) ready
 ), confirmed_transfers AS (
   SELECT e.transfer_id id,greatest(e.payout_cents-e.withheld_cents-e.transfer_reversed_cents,0) recorded
   FROM trainer_earnings e WHERE e.transfer_id IS NOT NULL
      AND (e.trainer_slug=p_trainer::text OR e.trainer_slug=(SELECT slug FROM account))
   UNION ALL
   SELECT t.provider_id,greatest(t.amount-coalesce((
      SELECT sum(r.amount) FROM program_payout_operations r
      WHERE r.kind='reversal' AND r.transfer_id=t.provider_id AND r.provider_id IS NOT NULL
   ),0),0)
   FROM program_payout_operations t JOIN program_orders p ON p.id=t.order_id
   WHERE p.trainer_id=p_trainer AND t.kind='transfer' AND t.provider_id IS NOT NULL
   UNION ALL
   SELECT t.provider_id,greatest(t.amount-coalesce((
      SELECT sum(r.amount) FROM creator_transfer_operations r
      WHERE r.kind='reversal' AND r.transfer_id=t.provider_id AND r.provider_id IS NOT NULL
   ),0),0)
   FROM creator_transfer_operations t JOIN creator_receipts p ON p.id=t.order_id
   WHERE p.trainer_id=p_trainer AND t.kind='transfer' AND t.provider_id IS NOT NULL
 ), bank AS (
   SELECT currency,sum(amount) amount FROM stripe_provider_state
   WHERE trainer_id=p_trainer AND kind='payout' AND status='paid' AND parent_id='bank_account'
     AND scope=(SELECT stripe_account_id FROM account) GROUP BY currency
 )
 SELECT jsonb_build_object(
    'pendingCents',coalesce((SELECT sum(greatest(payable-recorded,0)) FROM earnings,readiness WHERE held OR NOT ready),0),
    'availableCents',coalesce((SELECT sum(greatest(payable-recorded,0)) FROM earnings,readiness WHERE NOT held AND ready),0),
    'transferredCents',coalesce((SELECT sum(coalesce(s.amount,t.recorded))
       FROM confirmed_transfers t LEFT JOIN stripe_provider_state s
         ON s.id=t.id AND s.scope='platform' AND s.kind='transfer' AND s.trainer_id=p_trainer
         AND s.status IN ('matched','manual_reversal_review')),0),
    'bankPayouts',coalesce((SELECT jsonb_agg(jsonb_build_object('currency',currency,'amount',amount) ORDER BY currency) FROM bank),'[]'),
    'bankPayoutsTracked',EXISTS(SELECT 1 FROM stripe_provider_state
      WHERE trainer_id=p_trainer AND kind='payout' AND scope=(SELECT stripe_account_id FROM account))
 );
$$;
REVOKE ALL ON FUNCTION public.stripe_trainer_financial_summary(uuid) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.stripe_trainer_financial_summary(uuid) TO service_role;

-- Revisit already-linked transfers regardless of when they were created.
CREATE FUNCTION public.stripe_known_transfer_page(p_after text DEFAULT NULL)
RETURNS TABLE(id text) LANGUAGE sql STABLE SET search_path=public AS $$
  SELECT known.id FROM (
    SELECT transfer_id id FROM trainer_earnings WHERE transfer_id IS NOT NULL
    UNION
    SELECT provider_id FROM program_payout_operations
      WHERE kind='transfer' AND provider_id IS NOT NULL
    UNION
    SELECT provider_id FROM creator_transfer_operations
      WHERE kind='transfer' AND provider_id IS NOT NULL
  ) known
  WHERE p_after IS NULL OR known.id > p_after
  ORDER BY known.id LIMIT 15;
$$;
REVOKE ALL ON FUNCTION public.stripe_known_transfer_page(text) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.stripe_known_transfer_page(text) TO service_role;

COMMIT;
