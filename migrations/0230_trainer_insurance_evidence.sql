BEGIN;

-- Evidence is independent of launch eligibility. The existing certificate bucket stays private.
CREATE TABLE public.trainer_insurance_evidence (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  trainer_id uuid NOT NULL REFERENCES auth.users(id),
  issuer text NOT NULL CHECK (length(trim(issuer)) BETWEEN 1 AND 160),
  expires_on date NOT NULL CHECK (isfinite(expires_on)),
  document_path text NOT NULL UNIQUE,
  submitted_at timestamptz NOT NULL DEFAULT now(),
  status text NOT NULL DEFAULT 'pending' CHECK (status IN ('pending','verified','rejected')),
  reviewed_at timestamptz,
  reviewed_by uuid REFERENCES auth.users(id),
  CHECK ((status='pending' AND reviewed_at IS NULL AND reviewed_by IS NULL) OR
    (status<>'pending' AND reviewed_at IS NOT NULL AND reviewed_by IS NOT NULL))
);
CREATE INDEX trainer_insurance_evidence_owner_idx ON public.trainer_insurance_evidence(trainer_id,submitted_at DESC);
ALTER TABLE public.trainer_insurance_evidence ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.trainer_insurance_evidence FROM PUBLIC,anon,authenticated,service_role;
GRANT SELECT ON public.trainer_insurance_evidence TO authenticated;
CREATE POLICY trainer_insurance_evidence_read ON public.trainer_insurance_evidence
  FOR SELECT TO authenticated USING (trainer_id=(SELECT auth.uid()) OR public.has_role((SELECT auth.uid()),'admin'));

-- The existing certificate policy permits deleting orphans. Retain documents attached to reviews.
CREATE POLICY insurance_attached_evidence_delete_guard ON storage.objects AS RESTRICTIVE
  FOR DELETE TO authenticated USING (
    bucket_id<>'trainer-certificates' OR NOT EXISTS(
      SELECT 1 FROM public.trainer_insurance_evidence e WHERE e.document_path=storage.objects.name
    )
  );

CREATE FUNCTION public.submit_trainer_insurance_evidence(p_owner uuid,p_issuer text,p_expires date,p_path text)
RETURNS uuid LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
DECLARE evidence uuid;
BEGIN
  IF p_owner IS NULL OR p_owner IS DISTINCT FROM auth.uid() OR NOT public.account_can_act(p_owner)
    OR NOT EXISTS(SELECT 1 FROM public.profiles WHERE id=p_owner AND role='trainer')
  THEN RAISE EXCEPTION 'Trainer access required'; END IF;
  IF p_path IS NULL OR NOT starts_with(p_path,p_owner::text || '/insurance/')
    OR substring(p_path FROM length(p_owner::text || '/insurance/')+1) !~ '^[a-f0-9-]{36}$'
    OR p_expires IS NULL OR NOT isfinite(p_expires) OR p_expires <= (now() AT TIME ZONE 'UTC')::date
    OR NOT EXISTS(SELECT 1 FROM storage.objects WHERE bucket_id='trainer-certificates' AND name=p_path FOR SHARE)
  THEN RAISE EXCEPTION 'A current policy expiration date and your own private evidence are required'; END IF;
  INSERT INTO public.trainer_insurance_evidence(trainer_id,issuer,expires_on,document_path)
  VALUES(p_owner,trim(p_issuer),p_expires,p_path)
  ON CONFLICT (document_path) DO NOTHING RETURNING id INTO evidence;
  IF evidence IS NULL THEN
    SELECT id INTO evidence FROM public.trainer_insurance_evidence
      WHERE document_path=p_path AND trainer_id=p_owner AND issuer=trim(p_issuer) AND expires_on=p_expires;
  END IF;
  IF evidence IS NULL THEN RAISE EXCEPTION 'This document is already attached to a different submission'; END IF;
  RETURN evidence;
END
$$;

CREATE FUNCTION public.review_trainer_insurance_evidence(p_owner uuid,p_id uuid,p_approved boolean)
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
BEGIN
  IF p_owner IS NULL OR p_owner IS DISTINCT FROM auth.uid() OR NOT public.has_role(p_owner,'admin')
    OR NOT public.account_can_act(p_owner) OR p_approved IS NULL
  THEN RAISE EXCEPTION 'Administrator review required'; END IF;
  UPDATE public.trainer_insurance_evidence
  SET status=CASE WHEN p_approved THEN 'verified' ELSE 'rejected' END,reviewed_by=p_owner,reviewed_at=now()
  WHERE id=p_id AND trainer_id<>p_owner AND status='pending'
    AND (NOT p_approved OR expires_on > (now() AT TIME ZONE 'UTC')::date);
  IF NOT FOUND THEN RAISE EXCEPTION 'Only another administrator can review current pending evidence'; END IF;
END
$$;

REVOKE ALL ON FUNCTION public.submit_trainer_insurance_evidence(uuid,text,date,text),
  public.review_trainer_insurance_evidence(uuid,uuid,boolean) FROM PUBLIC,anon,authenticated,service_role;
GRANT EXECUTE ON FUNCTION public.submit_trainer_insurance_evidence(uuid,text,date,text),
  public.review_trainer_insurance_evidence(uuid,uuid,boolean) TO authenticated;

COMMIT;
