BEGIN;

-- Internal receipt references identify a completed charge without disclosing its
-- provider checkout, intent, account or payment-method identifiers.
ALTER TABLE public.checkout_payment_state ADD COLUMN receipt_id uuid NOT NULL DEFAULT gen_random_uuid();
ALTER TABLE public.private_booking_payments ADD COLUMN receipt_id uuid NOT NULL DEFAULT gen_random_uuid();
CREATE UNIQUE INDEX checkout_payment_receipt_id ON public.checkout_payment_state(receipt_id);
CREATE UNIQUE INDEX private_booking_payment_receipt_id ON public.private_booking_payments(receipt_id);
CREATE INDEX checkout_buyer_receipts ON public.checkout_payment_state(user_id,receipt_id);
CREATE INDEX private_booking_buyer_receipts ON public.private_session_access(member_id,checkout_id);

ALTER FUNCTION public.export_my_account_records(uuid,text,uuid) RENAME TO export_my_account_records_v198;
REVOKE ALL ON FUNCTION public.export_my_account_records_v198(uuid,text,uuid) FROM PUBLIC,anon,authenticated,service_role;

CREATE FUNCTION public.export_my_account_records(p_account uuid,p_section text,p_after uuid DEFAULT NULL)
RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path='' AS $$
DECLARE viewer uuid := auth.uid(); result jsonb;
BEGIN
  IF viewer IS NULL OR p_account IS DISTINCT FROM viewer
     OR NOT EXISTS (SELECT 1 FROM public.profiles WHERE id=viewer)
  THEN RAISE EXCEPTION 'Account access required' USING ERRCODE='42501'; END IF;

  IF p_section IS NULL OR p_section NOT IN ('checkout_receipts','private_receipts') THEN
    RETURN public.export_my_account_records_v198(p_account,p_section,p_after);
  END IF;

  WITH entries AS MATERIALIZED (
    SELECT id,record FROM (
      (SELECT p.receipt_id id,jsonb_build_object('id',p.receipt_id,'kind',p.kind,
        'price_cents',p.gross_cents,'refunded_cents',p.refunded_cents,'recorded_at',p.created_at) record
        FROM public.checkout_payment_state p
        WHERE p_section='checkout_receipts' AND p.user_id=viewer AND p.gross_cents>0
          AND NOT (p.kind='booking' AND EXISTS (
            SELECT 1 FROM public.private_booking_payments installment WHERE installment.payment_id=p.checkout_id
          ))
          AND (p_after IS NULL OR p.receipt_id>p_after)
        ORDER BY p.receipt_id LIMIT 101)
      UNION ALL
      (SELECT p.receipt_id,jsonb_build_object('id',p.receipt_id,'kind',p.stage,
        'price_cents',p.gross_cents,'refunded_cents',p.refunded_cents,'recorded_at',p.created_at)
        FROM public.private_booking_payments p
        JOIN public.private_session_access a ON a.checkout_id=p.booking_id
        WHERE p_section='private_receipts' AND a.member_id=viewer
          AND (p_after IS NULL OR p.receipt_id>p_after)
        ORDER BY p.receipt_id LIMIT 101)
    ) selected
  ), page AS (SELECT id,record FROM entries ORDER BY id LIMIT 100)
  SELECT jsonb_build_object('section',p_section,
    'records',coalesce((SELECT jsonb_agg(record ORDER BY id) FROM page),'[]'::jsonb),
    'next_cursor',CASE WHEN (SELECT count(*) FROM entries)>100 THEN (SELECT id FROM page ORDER BY id DESC LIMIT 1) END)
    INTO result;
  RETURN result;
END;
$$;
REVOKE ALL ON FUNCTION public.export_my_account_records(uuid,text,uuid) FROM PUBLIC,anon,authenticated,service_role;
GRANT EXECUTE ON FUNCTION public.export_my_account_records(uuid,text,uuid) TO authenticated;
COMMIT;
