BEGIN;

ALTER TABLE public.member_core_observations
  ADD COLUMN symptoms_discomfort text NOT NULL DEFAULT '' CHECK (char_length(symptoms_discomfort) <= 1200),
  ADD COLUMN strength_stability text NOT NULL DEFAULT '' CHECK (char_length(strength_stability) <= 1200),
  ADD COLUMN doming_coning text NOT NULL DEFAULT '' CHECK (char_length(doming_coning) <= 1200),
  ADD COLUMN breathing_exercise_progress text NOT NULL DEFAULT '' CHECK (char_length(breathing_exercise_progress) <= 1200),
  ADD COLUMN healthcare_professional_notes text NOT NULL DEFAULT '' CHECK (char_length(healthcare_professional_notes) <= 1200);

ALTER TABLE public.member_progress_entries
  ADD COLUMN goal_id uuid,
  ADD CONSTRAINT member_progress_owner_goal FOREIGN KEY (user_id, goal_id)
    REFERENCES public.member_fitness_goals(user_id, id) ON DELETE SET NULL (goal_id);

CREATE INDEX member_goal_progress_recent
  ON public.member_progress_entries (user_id, goal_id, metric, measured_on DESC, created_at DESC, id DESC)
  WHERE goal_id IS NOT NULL;

CREATE FUNCTION public.persist_member_progress_for_goal(
  p_id uuid, p_metric text, p_measured_on date, p_label text,
  p_value numeric, p_repetitions integer, p_minutes numeric, p_goal uuid
) RETURNS void
LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE member uuid := auth.uid();
BEGIN
  IF member IS NULL OR NOT EXISTS (
    SELECT 1 FROM public.profiles p WHERE p.id = member AND p.role = 'member'
  ) OR NOT public.account_can_act(member, false) THEN
    RAISE EXCEPTION 'Member account required';
  END IF;
  -- A member east of UTC can be one calendar day ahead of the database.
  IF p_measured_on > (now() AT TIME ZONE 'UTC')::date + 1 THEN
    RAISE EXCEPTION 'Measurement date is in the future';
  END IF;
  IF p_goal IS NOT NULL THEN
    PERFORM 1 FROM public.member_fitness_goals
    WHERE user_id = member AND id = p_goal AND p_metric = ANY(metrics)
    FOR SHARE;
    IF NOT FOUND THEN RAISE EXCEPTION 'Goal or progress type unavailable'; END IF;
  END IF;

  INSERT INTO public.member_progress_entries AS existing (
    user_id, id, metric, measured_on, label, value, repetitions, minutes, goal_id
  )
  VALUES (member, p_id, p_metric, p_measured_on, btrim(p_label), p_value, p_repetitions, p_minutes, p_goal)
  ON CONFLICT (user_id, id) DO UPDATE SET
    metric = excluded.metric, measured_on = excluded.measured_on, label = excluded.label,
    value = excluded.value, repetitions = excluded.repetitions, minutes = excluded.minutes
  WHERE existing.goal_id IS NOT DISTINCT FROM excluded.goal_id;
  IF NOT FOUND THEN RAISE EXCEPTION 'Progress entry already linked to a different journal'; END IF;
END
$$;

REVOKE ALL ON FUNCTION public.persist_member_progress_for_goal(uuid,text,date,text,numeric,integer,numeric,uuid)
  FROM PUBLIC, anon, authenticated;

CREATE OR REPLACE FUNCTION public.save_member_progress_entry(
  p_id uuid, p_metric text, p_measured_on date, p_label text DEFAULT '',
  p_value numeric DEFAULT NULL, p_repetitions integer DEFAULT NULL, p_minutes numeric DEFAULT NULL
) RETURNS void
LANGUAGE sql SECURITY DEFINER SET search_path = '' AS $$
  SELECT public.persist_member_progress_for_goal(
    p_id, p_metric, p_measured_on, p_label, p_value, p_repetitions, p_minutes, NULL
  );
$$;

CREATE FUNCTION public.save_member_goal_progress_entry(
  p_goal uuid, p_id uuid, p_metric text, p_measured_on date, p_label text DEFAULT '',
  p_value numeric DEFAULT NULL, p_repetitions integer DEFAULT NULL, p_minutes numeric DEFAULT NULL
) RETURNS void
LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
BEGIN
  IF p_goal IS NULL THEN RAISE EXCEPTION 'Goal or progress type unavailable'; END IF;
  PERFORM public.persist_member_progress_for_goal(
    p_id, p_metric, p_measured_on, p_label, p_value, p_repetitions, p_minutes, p_goal
  );
END
$$;

REVOKE ALL ON FUNCTION public.save_member_goal_progress_entry(uuid,uuid,text,date,text,numeric,integer,numeric)
  FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.save_member_goal_progress_entry(uuid,uuid,text,date,text,numeric,integer,numeric)
  TO authenticated;

CREATE TABLE public.member_goal_milestones (
  user_id uuid NOT NULL,
  goal_id uuid NOT NULL,
  id uuid NOT NULL,
  title text NOT NULL CHECK (char_length(btrim(title)) BETWEEN 1 AND 120),
  completed boolean NOT NULL DEFAULT false,
  created_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (user_id, goal_id, id),
  FOREIGN KEY (user_id, goal_id) REFERENCES public.member_fitness_goals(user_id, id) ON DELETE CASCADE
);

ALTER TABLE public.member_goal_milestones ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.member_goal_milestones FROM PUBLIC, anon, authenticated;
GRANT SELECT, DELETE ON public.member_goal_milestones TO authenticated;
GRANT INSERT (user_id, goal_id, id, title), UPDATE (completed)
  ON public.member_goal_milestones TO authenticated;

CREATE POLICY member_goal_milestones_owner ON public.member_goal_milestones
  TO authenticated USING (user_id = (SELECT auth.uid()))
  WITH CHECK (user_id = (SELECT auth.uid()));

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
  );
END
$$;
COMMIT;
