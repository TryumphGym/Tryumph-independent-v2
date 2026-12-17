BEGIN;

-- Internal receipt accounting only. No checkout, payout, transfer or webhook is wired to it.
CREATE TABLE public.live_sponsor_receipt_reconciliation (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  source text NOT NULL,
  receipt_reference text NOT NULL,
  delivery_slot uuid NOT NULL,
  campaign_id uuid NOT NULL,
  trainer_id uuid NOT NULL,
  revision integer NOT NULL CHECK (revision >= 1),
  evidence_reference text NOT NULL,
  gross_cents integer NOT NULL CHECK (gross_cents >= 0),
  fee_cents integer NOT NULL CHECK (fee_cents BETWEEN 0 AND gross_cents),
  trainer_cents integer GENERATED ALWAYS AS ((gross_cents - fee_cents) / 2) STORED,
  platform_cents integer GENERATED ALWAYS AS ((gross_cents - fee_cents) - (gross_cents - fee_cents) / 2) STORED,
  recorded_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (source, receipt_reference, revision),
  UNIQUE (delivery_slot, revision)
);
ALTER TABLE public.live_sponsor_receipt_reconciliation ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.live_sponsor_receipt_reconciliation FROM PUBLIC,anon,authenticated,service_role;
CREATE INDEX live_sponsor_reconciliation_trainer_idx ON public.live_sponsor_receipt_reconciliation(trainer_id, recorded_at);

-- Only trusted operations can submit evidence already verified outside this function. Never call from
-- impression reporting. One scoped receipt maps to one attribution slot until a provider contract
-- specifies how to allocate aggregated proceeds. Corrections replace totals through an audited revision.
CREATE FUNCTION public.record_live_sponsor_reconciliation(
  p_source text,p_receipt text,p_slot uuid,p_revision integer,p_evidence text,p_gross integer,p_fee integer
) RETURNS uuid LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
DECLARE existing public.live_sponsor_receipt_reconciliation%ROWTYPE;
DECLARE previous public.live_sponsor_receipt_reconciliation%ROWTYPE;
DECLARE slot public.live_sponsor_delivery_slots%ROWTYPE;
DECLARE stored uuid;
BEGIN
  IF p_source IS NULL OR p_source !~ '^[a-z0-9_-]{2,40}$'
    OR p_receipt IS NULL OR p_receipt !~ '^[A-Za-z0-9._:-]{3,200}$'
    OR p_slot IS NULL OR p_revision IS NULL OR p_revision < 1
    OR p_evidence IS NULL OR length(trim(p_evidence)) NOT BETWEEN 1 AND 250
    OR p_gross IS NULL OR p_fee IS NULL OR p_gross < 0 OR p_fee < 0 OR p_fee > p_gross
  THEN RAISE EXCEPTION 'Invalid verified sponsorship receipt'; END IF;
  PERFORM pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended('live-receipt:' || p_source || ':' || p_receipt,0));
  SELECT * INTO existing FROM public.live_sponsor_receipt_reconciliation
  WHERE source=p_source AND receipt_reference=p_receipt AND revision=p_revision;
  IF FOUND THEN
    IF existing.delivery_slot<>p_slot OR existing.evidence_reference<>trim(p_evidence)
      OR existing.gross_cents<>p_gross OR existing.fee_cents<>p_fee
    THEN RAISE EXCEPTION 'Sponsorship receipt replay conflicts with prior evidence'; END IF;
    RETURN existing.id;
  END IF;
  SELECT * INTO previous FROM public.live_sponsor_receipt_reconciliation
    WHERE source=p_source AND receipt_reference=p_receipt ORDER BY revision DESC LIMIT 1;
  IF p_revision <> coalesce(previous.revision,0)+1 OR
    (previous.id IS NOT NULL AND previous.delivery_slot<>p_slot)
  THEN RAISE EXCEPTION 'Sponsorship correction must follow the existing receipt'; END IF;
  IF previous.id IS NULL THEN
    SELECT * INTO slot FROM public.live_sponsor_delivery_slots WHERE id=p_slot AND impression_at IS NOT NULL;
    -- The matching impression records that the water break, paid access and opt-in checks
    -- ran at delivery. Also require opt-in for recognizing a new receipt. Corrections remain
    -- available for an existing receipt after withdrawal, including a correction to zero.
    IF NOT FOUND OR NOT EXISTS (SELECT 1 FROM public.trainer_live_sponsor_preferences
      WHERE trainer_id=slot.trainer_id AND NOT opted_out FOR SHARE)
    THEN RAISE EXCEPTION 'An eligible impression and trainer opt-in are required'; END IF;
  ELSE
    slot.trainer_id := previous.trainer_id;
    slot.campaign_id := previous.campaign_id;
  END IF;
  INSERT INTO public.live_sponsor_receipt_reconciliation(
    source,receipt_reference,delivery_slot,campaign_id,trainer_id,revision,evidence_reference,gross_cents,fee_cents
  ) VALUES(p_source,p_receipt,p_slot,slot.campaign_id,slot.trainer_id,p_revision,trim(p_evidence),p_gross,p_fee)
  RETURNING id INTO stored;
  RETURN stored;
END
$$;

CREATE FUNCTION public.live_sponsor_reconciliation_summary(p_trainer uuid)
RETURNS jsonb LANGUAGE sql STABLE SECURITY DEFINER SET search_path='' AS $$
  WITH latest AS (
    SELECT DISTINCT ON (source,receipt_reference) gross_cents,fee_cents,trainer_cents,platform_cents
    FROM public.live_sponsor_receipt_reconciliation WHERE p_trainer IS NULL OR trainer_id=p_trainer
    ORDER BY source,receipt_reference,revision DESC
  )
  SELECT jsonb_build_object(
    'receipts',count(*),
    'grossCents',coalesce(sum(gross_cents),0),
    'feeCents',coalesce(sum(fee_cents),0),
    'trainerCents',coalesce(sum(trainer_cents),0),
    'platformCents',coalesce(sum(platform_cents),0)
  ) FROM latest
$$;

REVOKE ALL ON FUNCTION public.record_live_sponsor_reconciliation(text,text,uuid,integer,text,integer,integer),
  public.live_sponsor_reconciliation_summary(uuid) FROM PUBLIC,anon,authenticated,service_role;
GRANT EXECUTE ON FUNCTION public.record_live_sponsor_reconciliation(text,text,uuid,integer,text,integer,integer),
  public.live_sponsor_reconciliation_summary(uuid) TO service_role;

COMMIT;
