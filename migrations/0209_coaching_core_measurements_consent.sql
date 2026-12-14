BEGIN;
-- Existing coaching grants confer no access to private core measurements.
ALTER TABLE public.coaching_relationships
 DROP CONSTRAINT coaching_journal_scopes_valid,
 ADD CONSTRAINT coaching_journal_scopes_valid CHECK (
 journal_scopes <@ ARRAY['weight','body_measurement','strength','endurance','fitness_goals','core_observations']
 AND array_position(journal_scopes,NULL) IS NULL AND cardinality(journal_scopes)<=6
 AND (state='active' OR cardinality(journal_scopes)=0));
ALTER TABLE public.coaching_progress_access_log
 DROP CONSTRAINT coaching_progress_access_log_scope_check,
 ADD CONSTRAINT coaching_progress_access_log_scope_check CHECK (
 scope IN ('goal','workout_history','weight','body_measurement','strength','endurance','fitness_goals','progress_photo','core_observations'));
CREATE OR REPLACE FUNCTION public.set_coaching_permission_for_account(p_owner uuid,p_trainer uuid,p_scope text,p_enabled boolean)
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $goals$
BEGIN
 IF p_owner IS NULL OR p_owner IS DISTINCT FROM auth.uid() THEN RAISE EXCEPTION 'Expected member account required' USING ERRCODE='42501'; END IF;
 IF p_scope IS NULL OR p_scope NOT IN ('fitness_goals','core_observations') THEN
  PERFORM public.set_coaching_progress_permission(p_trainer,p_scope,p_enabled); RETURN;
 END IF;
 IF p_enabled IS NULL OR NOT EXISTS(SELECT 1 FROM public.profiles WHERE id=p_owner AND role='member') THEN
  RAISE EXCEPTION 'Member permission required'; END IF;
 IF p_enabled AND (NOT public.account_can_act(p_owner,false) OR NOT public.trainer_is_eligible(p_trainer,false)
 OR EXISTS(SELECT 1 FROM public.message_controls c WHERE c.blocked AND (
 (c.user_id=p_owner AND c.other_id=p_trainer) OR (c.user_id=p_trainer AND c.other_id=p_owner)))) THEN
  RAISE EXCEPTION 'Coaching relationship unavailable'; END IF;
 UPDATE public.coaching_relationships SET journal_scopes=CASE WHEN p_enabled
 THEN array_append(array_remove(journal_scopes,p_scope),p_scope)
 ELSE array_remove(journal_scopes,p_scope) END,updated_at=now()
 WHERE member_id=p_owner AND trainer_id=p_trainer AND state='active';
 IF NOT FOUND THEN RAISE EXCEPTION 'Active coaching relationship required'; END IF;
END;
$goals$;
CREATE OR REPLACE FUNCTION public.coaching_progress_for_account(p_owner uuid,p_member uuid,p_scope text)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $goals$
DECLARE result jsonb;
BEGIN
 IF p_owner IS NULL OR p_owner IS DISTINCT FROM auth.uid() THEN RAISE EXCEPTION 'Expected trainer account required' USING ERRCODE='42501'; END IF;
 IF p_scope IS NULL OR p_scope NOT IN ('fitness_goals','core_observations') THEN RETURN public.read_coaching_progress(p_member,p_scope); END IF;
 IF NOT public.trainer_is_eligible(p_owner,false) OR NOT public.account_can_act(p_member,false)
 OR NOT EXISTS(SELECT 1 FROM public.profiles WHERE id=p_member AND role='member')
 OR EXISTS(SELECT 1 FROM public.message_controls c WHERE c.blocked AND (
 (c.user_id=p_owner AND c.other_id=p_member) OR (c.user_id=p_member AND c.other_id=p_owner))) THEN
 RAISE EXCEPTION 'Coaching progress access denied'; END IF;
 PERFORM 1 FROM public.coaching_relationships WHERE member_id=p_member AND trainer_id=p_owner
 AND state='active' AND p_scope=ANY(journal_scopes) FOR SHARE;
 IF NOT FOUND THEN RAISE EXCEPTION 'Coaching progress access denied'; END IF;
 IF p_scope='core_observations' THEN
  SELECT jsonb_build_object('core',coalesce(jsonb_agg(jsonb_build_object(
   'observed_on',o.observed_on,'above_cm',o.above_cm,'at_cm',o.at_cm,'below_cm',o.below_cm)
   ORDER BY o.observed_on DESC,o.id),'[]'::jsonb)) INTO result
  FROM (SELECT id,observed_on,above_cm,at_cm,below_cm FROM public.member_core_observations
   WHERE user_id=p_member AND coalesce(above_cm,at_cm,below_cm) IS NOT NULL
   ORDER BY observed_on DESC,id LIMIT 50) o;
 ELSE
 SELECT jsonb_build_object('goals',coalesce(jsonb_agg(jsonb_build_object('title',g.title,'completed',g.completed)
 ORDER BY g.created_at DESC,g.id),'[]'::jsonb)) INTO result FROM (
 SELECT title,completed,created_at,id FROM public.member_fitness_goals WHERE user_id=p_member ORDER BY created_at DESC,id LIMIT 100) g;
 END IF;
 INSERT INTO public.coaching_progress_access_log(member_id,trainer_id,scope) VALUES(p_member,p_owner,p_scope);
 RETURN result;
END;
$goals$;
COMMIT;
