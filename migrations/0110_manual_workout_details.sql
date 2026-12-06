BEGIN;

ALTER TABLE public.member_workout_log
  ADD COLUMN activity_on date CHECK (isfinite(activity_on) AND activity_on >= DATE '1900-01-01'),
  ADD COLUMN duration_minutes smallint CHECK (duration_minutes BETWEEN 1 AND 1440),
  ADD COLUMN intensity text CHECK (intensity IN ('light','moderate','vigorous')),
  ADD COLUMN notes text NOT NULL DEFAULT '' CHECK (length(notes) <= 1000);

GRANT INSERT (activity_on,duration_minutes,intensity,notes),
  UPDATE (title,activity_on,duration_minutes,intensity,notes), DELETE
  ON public.member_workout_log TO authenticated;

CREATE POLICY member_workout_log_owner_update ON public.member_workout_log
  FOR UPDATE TO authenticated USING (user_id = (SELECT auth.uid()))
  WITH CHECK (user_id = (SELECT auth.uid()));
CREATE POLICY member_workout_log_owner_delete ON public.member_workout_log
  FOR DELETE TO authenticated USING (user_id = (SELECT auth.uid()));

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
    'format_version', 1,
    'exported_at', now(),
    'goals', (SELECT coalesce(jsonb_agg(jsonb_build_object('id',g.id,'title',g.title,'completed',g.completed,'created_at',g.created_at,'metrics',g.metrics) ORDER BY g.created_at, g.id), '[]'::jsonb)
      FROM public.member_fitness_goals g WHERE g.user_id = viewer),
    'current_goal', (SELECT g.goal FROM public.member_personal_goals g WHERE g.user_id = viewer),
    'workout_log', (SELECT coalesce(jsonb_agg(jsonb_build_object('id',w.id,'title',w.title,'logged_at',w.logged_at,'activity_on',w.activity_on,'duration_minutes',w.duration_minutes,'intensity',w.intensity,'notes',w.notes) ORDER BY w.logged_at, w.id), '[]'::jsonb)
      FROM public.member_workout_log w WHERE w.user_id = viewer),
    'progress', (SELECT coalesce(jsonb_agg(jsonb_build_object('id',e.id,'metric',e.metric,'date',e.measured_on,'label',e.label,'value',e.value,'repetitions',e.repetitions,'minutes',e.minutes,'created_at',e.created_at) ORDER BY e.measured_on, e.id), '[]'::jsonb)
      FROM public.member_progress_entries e WHERE e.user_id = viewer),
    'core_observations', (SELECT coalesce(jsonb_agg(jsonb_build_object('id',e.id,'date',e.observed_on,'method',e.method,'above_cm',e.above_cm,'at_cm',e.at_cm,'below_cm',e.below_cm,'notes',e.notes) ORDER BY e.observed_on, e.id), '[]'::jsonb)
      FROM public.member_core_observations e WHERE e.user_id = viewer)
  );
END
$$;
COMMIT;
