BEGIN;

CREATE TABLE public.member_personal_goals (
  user_id uuid PRIMARY KEY DEFAULT auth.uid() REFERENCES auth.users(id) ON DELETE CASCADE,
  goal text NOT NULL CHECK (char_length(goal) <= 200)
);

CREATE TABLE public.member_workout_log (
  user_id uuid NOT NULL DEFAULT auth.uid() REFERENCES auth.users(id) ON DELETE CASCADE,
  id uuid NOT NULL,
  title text NOT NULL CHECK (char_length(btrim(title)) BETWEEN 1 AND 120),
  logged_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (user_id, id)
);

CREATE INDEX member_workout_log_recent
  ON public.member_workout_log (user_id, logged_at DESC, id DESC);

ALTER TABLE public.member_personal_goals ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.member_workout_log ENABLE ROW LEVEL SECURITY;

REVOKE ALL ON public.member_personal_goals, public.member_workout_log FROM PUBLIC, anon, authenticated;
GRANT SELECT, INSERT, UPDATE ON public.member_personal_goals TO authenticated;
GRANT SELECT, INSERT (user_id, id, title) ON public.member_workout_log TO authenticated;
GRANT ALL ON public.member_personal_goals, public.member_workout_log TO service_role;

CREATE POLICY member_personal_goal_owner ON public.member_personal_goals
  FOR ALL TO authenticated USING (user_id = (SELECT auth.uid()))
  WITH CHECK (user_id = (SELECT auth.uid()));
CREATE POLICY member_workout_log_owner_read ON public.member_workout_log
  FOR SELECT TO authenticated USING (user_id = (SELECT auth.uid()));
CREATE POLICY member_workout_log_owner_insert ON public.member_workout_log
  FOR INSERT TO authenticated WITH CHECK (user_id = (SELECT auth.uid()));

COMMIT;
