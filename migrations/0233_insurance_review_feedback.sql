BEGIN;

ALTER TABLE public.trainer_insurance_evidence ADD COLUMN review_note text NOT NULL DEFAULT ''
  CHECK (length(review_note)<=1000);

CREATE FUNCTION public.review_trainer_insurance_evidence_with_feedback(
  p_owner uuid,p_id uuid,p_approved boolean,p_note text
) RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
BEGIN
  IF p_note IS NULL OR length(trim(p_note))>1000 OR (p_approved=false AND trim(p_note)='') THEN
    RAISE EXCEPTION 'Give the trainer a reason when rejecting evidence';
  END IF;
  PERFORM public.review_trainer_insurance_evidence(p_owner,p_id,p_approved);
  UPDATE public.trainer_insurance_evidence SET review_note=trim(p_note) WHERE id=p_id AND reviewed_by=p_owner;
END
$$;

REVOKE ALL ON FUNCTION public.review_trainer_insurance_evidence_with_feedback(uuid,uuid,boolean,text)
  FROM PUBLIC,anon,authenticated,service_role;
GRANT EXECUTE ON FUNCTION public.review_trainer_insurance_evidence_with_feedback(uuid,uuid,boolean,text)
  TO authenticated;

COMMIT;
