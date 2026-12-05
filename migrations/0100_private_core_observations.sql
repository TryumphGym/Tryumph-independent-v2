BEGIN;
CREATE TABLE public.member_core_observations (
  user_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  id uuid NOT NULL,
  observed_on date NOT NULL CHECK (observed_on >= date '1900-01-01'),
  method text NOT NULL CHECK (char_length(btrim(method)) BETWEEN 1 AND 100),
  above_cm numeric(5,2) CHECK (above_cm BETWEEN 0 AND 50),
  at_cm numeric(5,2) CHECK (at_cm BETWEEN 0 AND 50),
  below_cm numeric(5,2) CHECK (below_cm BETWEEN 0 AND 50),
  notes text NOT NULL DEFAULT '' CHECK (char_length(notes) <= 1200),
  PRIMARY KEY (user_id, id)
);
ALTER TABLE public.member_core_observations ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.member_core_observations FROM PUBLIC, anon, authenticated;
GRANT SELECT, INSERT, DELETE ON public.member_core_observations TO authenticated;
CREATE POLICY member_core_observations_owner ON public.member_core_observations TO authenticated
  USING (user_id = (SELECT auth.uid()))
  WITH CHECK (user_id = (SELECT auth.uid()) AND observed_on <= (now() AT TIME ZONE 'UTC')::date + 1);
COMMIT;
