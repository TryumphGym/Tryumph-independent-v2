-- Execute against the isolated Tryumph QA project only. All fixture writes roll back.
BEGIN;
DO $test$
DECLARE
  reporter constant uuid := 'ce670000-0000-4000-8000-000000000001';
  reported constant uuid := 'ce670000-0000-4000-8000-000000000002';
  reviewer constant uuid := 'ce670000-0000-4000-8000-000000000003';
  report constant uuid := 'ce670000-0000-4000-8000-000000000004';
BEGIN
  INSERT INTO auth.users(id,email,raw_app_meta_data,raw_user_meta_data,is_anonymous)
  SELECT id,id::text || '@example.invalid','{"provider":"email"}',
    '{"adult_confirmed":true,"requested_role":"member","name":"Synthetic QA Moderation"}',false
  FROM unnest(ARRAY[reporter,reported,reviewer]) id;
  INSERT INTO public.user_roles(user_id,role) VALUES(reviewer,'admin');

  SET LOCAL ROLE authenticated;
  PERFORM set_config('request.jwt.claim.sub',reporter::text,true);
  INSERT INTO public.content_reports(id,reporter_id,target_type,target_id,reason)
  VALUES(report,reporter,'user',reported,'harassment');
  IF EXISTS(SELECT 1 FROM public.content_reports WHERE id=report) THEN
    RAISE EXCEPTION 'Reporter can read the private admin case';
  END IF;
  BEGIN
    PERFORM public.review_content_report(report,'resolved','Synthetic unauthorized review');
    RAISE EXCEPTION 'Reporter reviewed their own case';
  EXCEPTION WHEN raise_exception THEN
    IF SQLERRM <> 'Invalid review' THEN RAISE; END IF;
  END;

  PERFORM set_config('request.jwt.claim.sub',reported::text,true);
  IF EXISTS(SELECT 1 FROM public.content_reports WHERE id=report) THEN
    RAISE EXCEPTION 'Reported account can read the private case';
  END IF;

  PERFORM set_config('request.jwt.claim.sub',reviewer::text,true);
  IF NOT EXISTS(SELECT 1 FROM public.content_reports WHERE id=report AND status='open') THEN
    RAISE EXCEPTION 'Submitted case did not reach the admin queue';
  END IF;
  PERFORM public.review_content_report(report,'reviewing','Synthetic QA escalation');
  IF NOT EXISTS(SELECT 1 FROM public.content_reports WHERE id=report AND status='reviewing') THEN
    RAISE EXCEPTION 'Independent admin escalation did not persist';
  END IF;
  PERFORM public.review_content_report(report,'resolved','Synthetic QA resolution');
  IF NOT EXISTS(SELECT 1 FROM public.content_reports
    WHERE id=report AND status='resolved' AND reviewed_at IS NOT NULL) THEN
    RAISE EXCEPTION 'Independent admin resolution did not persist';
  END IF;
  RESET ROLE;
  IF (SELECT count(*) FROM public.moderation_actions
      WHERE actor_id=reviewer AND target_type='report' AND target_id=report::text
        AND action IN ('reviewing','resolved')) <> 2 THEN
    RAISE EXCEPTION 'Expected actor-bound escalation and resolution audit records';
  END IF;
END $test$;
ROLLBACK;

SELECT NOT EXISTS(SELECT 1 FROM public.content_reports
  WHERE id='ce670000-0000-4000-8000-000000000004')
  AND NOT EXISTS(SELECT 1 FROM auth.users WHERE id IN (
    'ce670000-0000-4000-8000-000000000001',
    'ce670000-0000-4000-8000-000000000002',
    'ce670000-0000-4000-8000-000000000003'
  )) AS qa_safety_fixture_rolled_back;
