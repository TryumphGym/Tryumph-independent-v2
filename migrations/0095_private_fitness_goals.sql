BEGIN;

CREATE TABLE public.member_fitness_goals (
  user_id uuid NOT NULL DEFAULT auth.uid() REFERENCES auth.users(id) ON DELETE CASCADE,
  id uuid NOT NULL,
  title text NOT NULL CHECK (char_length(btrim(title)) BETWEEN 1 AND 120),
  completed boolean NOT NULL DEFAULT false,
  created_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (user_id, id)
);

ALTER TABLE public.member_fitness_goals ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.member_fitness_goals FROM PUBLIC, anon, authenticated;
GRANT SELECT, DELETE ON public.member_fitness_goals TO authenticated;
GRANT INSERT (user_id, id, title), UPDATE (title, completed) ON public.member_fitness_goals TO authenticated;
CREATE POLICY member_fitness_goals_owner ON public.member_fitness_goals
  TO authenticated USING (user_id = (SELECT auth.uid()))
  WITH CHECK (user_id = (SELECT auth.uid()));

COMMIT;
