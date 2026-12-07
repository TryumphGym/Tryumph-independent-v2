BEGIN;
-- The legacy export remains invoker/RLS protected. This narrow extension
-- reads explicitly owner-bound fields from newer private tables.
CREATE FUNCTION public.export_my_fitness_extensions(p_account uuid)
RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path='' AS $export$
DECLARE viewer uuid := auth.uid();
BEGIN
 IF viewer IS NULL OR viewer IS DISTINCT FROM p_account
 OR NOT EXISTS(SELECT 1 FROM public.profiles p WHERE p.id=viewer AND p.role='member')
 THEN RAISE EXCEPTION 'Member account access required' USING ERRCODE='42501'; END IF;
 RETURN jsonb_build_object(
  'matching_preferences',(SELECT p.preferences FROM public.member_matching_preferences p WHERE p.user_id=viewer),
  'partner_directory_listing',(SELECT jsonb_build_object('interest',p.interest,'updated_at',p.updated_at) FROM public.member_partner_discovery p WHERE p.user_id=viewer),
  'calendar_plans',(SELECT coalesce(jsonb_agg(jsonb_build_object('id',p.id,'title',p.title,'starts_at',p.starts_at,'reminder_minutes',r.lead_minutes) ORDER BY p.starts_at,p.id),'[]'::jsonb)
    FROM public.member_calendar_plans p LEFT JOIN public.member_calendar_reminders r ON r.member_id=p.member_id AND r.plan_id=p.id WHERE p.member_id=viewer),
  'workout_playback_progress',(SELECT coalesce(jsonb_agg(jsonb_build_object('video_id',p.video_id,'position_seconds',p.position_seconds,'completed',p.completed,'updated_at',p.updated_at) ORDER BY p.updated_at,p.video_id),'[]'::jsonb)
    FROM public.member_workout_playback_progress p WHERE p.user_id=viewer),
  'own_shared_goal_summaries',(SELECT coalesce(jsonb_agg(jsonb_build_object('summary',p.summary,'updated_at',p.updated_at) ORDER BY p.updated_at,p.partner_id),'[]'::jsonb)
    FROM public.member_partner_goal_shares p WHERE p.member_id=viewer),
  'live_privacy_overrides',(SELECT coalesce(jsonb_agg(o.session_id ORDER BY o.session_id),'[]'::jsonb)
    FROM public.member_live_privacy_overrides o WHERE o.user_id=viewer),
  'notification_preferences',(SELECT to_jsonb(n)-'user_id' FROM public.notification_preferences n WHERE n.user_id=viewer)
 );
END;
$export$;
REVOKE ALL ON FUNCTION public.export_my_fitness_extensions(uuid) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.export_my_fitness_extensions(uuid) TO authenticated;
CREATE OR REPLACE FUNCTION public.export_my_fitness_data(p_account uuid) RETURNS jsonb
LANGUAGE plpgsql STABLE SECURITY INVOKER SET search_path = '' AS $$
DECLARE viewer uuid := auth.uid();
BEGIN
  IF viewer IS NULL OR viewer IS DISTINCT FROM p_account
    OR NOT EXISTS (SELECT 1 FROM public.profiles WHERE id = viewer AND role = 'member')
  THEN
    RAISE EXCEPTION 'Member account access required';
  END IF;

  RETURN jsonb_build_object(
    'format_version', 2,
    'exported_at', now(),
    'goals', (SELECT coalesce(jsonb_agg(jsonb_build_object('id',g.id,'title',g.title,'completed',g.completed,'created_at',g.created_at,'metrics',g.metrics) ORDER BY g.created_at, g.id), '[]'::jsonb)
      FROM public.member_fitness_goals g WHERE g.user_id = viewer),
    'current_goal', (SELECT g.goal FROM public.member_personal_goals g WHERE g.user_id = viewer),
    'milestones', (SELECT coalesce(jsonb_agg(jsonb_build_object('id',m.id,'goal_id',m.goal_id,'title',m.title,'completed',m.completed,'created_at',m.created_at) ORDER BY m.created_at, m.goal_id, m.id), '[]'::jsonb)
      FROM public.member_goal_milestones m WHERE m.user_id = viewer),
    'workout_log', (SELECT coalesce(jsonb_agg(jsonb_build_object('id',w.id,'title',w.title,'logged_at',w.logged_at,'activity_on',w.activity_on,'duration_minutes',w.duration_minutes,'intensity',w.intensity,'notes',w.notes) ORDER BY w.logged_at, w.id), '[]'::jsonb)
      FROM public.member_workout_log w WHERE w.user_id = viewer),
    'progress', (SELECT coalesce(jsonb_agg(jsonb_build_object('id',e.id,'metric',e.metric,'date',e.measured_on,'label',e.label,'value',e.value,'repetitions',e.repetitions,'minutes',e.minutes,'created_at',e.created_at,'goal_id',e.goal_id) ORDER BY e.measured_on, e.id), '[]'::jsonb)
      FROM public.member_progress_entries e WHERE e.user_id = viewer),
    'core_observations', (SELECT coalesce(jsonb_agg(jsonb_build_object('id',e.id,'date',e.observed_on,'method',e.method,'above_cm',e.above_cm,'at_cm',e.at_cm,'below_cm',e.below_cm,'notes',e.notes,
      'symptoms_discomfort',e.symptoms_discomfort,
      'strength_stability',e.strength_stability,
      'doming_coning',e.doming_coning,
      'breathing_exercise_progress',e.breathing_exercise_progress,
      'healthcare_professional_notes',e.healthcare_professional_notes) ORDER BY e.observed_on, e.id), '[]'::jsonb)
      FROM public.member_core_observations e WHERE e.user_id = viewer)
  ) || public.export_my_fitness_extensions(p_account);
END
$$;

COMMIT;
