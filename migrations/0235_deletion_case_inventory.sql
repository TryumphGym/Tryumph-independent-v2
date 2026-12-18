BEGIN;

-- Read-only, revision-bound evidence for policy review. Counts do not determine eligibility.
CREATE FUNCTION public.preview_deletion_case_inventory(p_actor uuid,p_case uuid,p_revision integer)
RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path='' AS $$
DECLARE subject uuid;
DECLARE case_state text;
BEGIN
  IF p_actor IS NULL OR NOT public.has_role(p_actor,'admin') OR NOT public.account_can_act(p_actor,false) THEN
    RAISE EXCEPTION 'Deletion review access required';
  END IF;
  SELECT r.account_id,c.review_state INTO subject,case_state
  FROM public.account_deletion_cases c LEFT JOIN public.account_deletion_requests r ON r.case_id=c.case_id
  WHERE c.case_id=p_case AND c.review_revision=p_revision;
  IF NOT FOUND THEN RAISE EXCEPTION 'Deletion review changed'; END IF;
  RETURN jsonb_build_object(
    'linked',subject IS NOT NULL,
    'onHold',case_state='on_hold',
    'fitnessGoals',(SELECT count(*) FROM public.member_fitness_goals WHERE user_id=subject),
    'progressEntries',(SELECT count(*) FROM public.member_progress_entries WHERE user_id=subject),
    'manualWorkouts',(SELECT count(*) FROM public.member_workout_log WHERE user_id=subject),
    'knownPrivateObjects',(SELECT count(*) FROM storage.objects
      WHERE bucket_id IN ('member-progress-photos','program-downloads','trainer-certificates')
        AND starts_with(name,subject::text||'/')),
    'authoredPosts',(SELECT count(*) FROM public.posts WHERE author_id=subject),
    'ownedTrybes',(SELECT count(*) FROM public.trybes WHERE owner_id=subject),
    'privateBookings',(SELECT count(*) FROM public.private_session_access WHERE member_id=subject OR trainer_id=subject),
    'classPaymentReferences',(SELECT count(*) FROM public.live_payment_links WHERE user_id=subject)
  );
END
$$;

REVOKE ALL ON FUNCTION public.preview_deletion_case_inventory(uuid,uuid,integer) FROM PUBLIC,anon,authenticated,service_role;
GRANT EXECUTE ON FUNCTION public.preview_deletion_case_inventory(uuid,uuid,integer) TO service_role;

COMMIT;
