BEGIN;

-- Cancel only the scheduled edition and instant observed by the owner.
DROP FUNCTION public.set_creator_program_release(uuid,uuid,uuid,timestamptz);
CREATE FUNCTION public.set_creator_program_release(p_owner uuid,p_program uuid,p_edition uuid,p_at timestamptz,p_expected_at timestamptz DEFAULT NULL)
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
DECLARE p public.trainer_programs%ROWTYPE;
BEGIN
 IF p_owner IS NULL OR p_owner IS DISTINCT FROM auth.uid() OR NOT public.account_can_act(p_owner,false)
 OR NOT EXISTS(SELECT 1 FROM public.profiles WHERE id=p_owner AND role='trainer') OR p_program IS NULL
 THEN RAISE EXCEPTION 'Expected trainer account required' USING ERRCODE='42501'; END IF;
 PERFORM pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtext('program-release:'||p_program::text));
 SELECT * INTO p FROM public.trainer_programs WHERE id=p_program AND trainer_id=p_owner FOR UPDATE;
 IF p.id IS NULL THEN RAISE EXCEPTION 'Own program required' USING ERRCODE='42501'; END IF;
 IF p_at IS NULL THEN
  UPDATE public.creator_program_release_jobs SET state='cancelled',updated_at=now()
  WHERE program_id=p_program AND trainer_id=p_owner AND state='scheduled'
    AND edition_id=p_edition AND scheduled_at=p_expected_at
    AND publication_revision=p.publication_revision;
  IF NOT FOUND THEN RAISE EXCEPTION 'Release schedule changed. Refresh before cancelling.'; END IF;
  INSERT INTO public.program_audit(actor,program_id,action) VALUES(p_owner,p_program,'scheduled_release_cancelled');
  RETURN;
 END IF;
 IF NOT isfinite(p_at) OR p_at<now()+interval '5 minutes' OR p_at>now()+interval '90 days'
 OR p_edition IS NULL OR p_edition IS DISTINCT FROM p.current_edition
 OR NOT tryumph_internal.program_release_eligible(p_program,p_edition,p_owner)
 THEN RAISE EXCEPTION 'Choose an eligible unpublished approved edition and a release 5 minutes to 90 days in the future'; END IF;
 INSERT INTO public.creator_program_release_jobs(program_id,trainer_id,edition_id,publication_revision,scheduled_at,state)
 VALUES(p_program,p_owner,p_edition,p.publication_revision,p_at,'scheduled')
 ON CONFLICT(program_id) DO UPDATE SET trainer_id=excluded.trainer_id,edition_id=excluded.edition_id,
 publication_revision=excluded.publication_revision,scheduled_at=excluded.scheduled_at,state='scheduled',updated_at=now();
 INSERT INTO public.program_audit(actor,program_id,action,detail) VALUES(p_owner,p_program,'scheduled_release_saved',p_at::text);
END;
$$;

REVOKE ALL ON FUNCTION public.set_creator_program_release(uuid,uuid,uuid,timestamptz,timestamptz)
  FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.set_creator_program_release(uuid,uuid,uuid,timestamptz,timestamptz)
  TO authenticated;

COMMIT;
