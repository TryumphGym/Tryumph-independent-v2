BEGIN;
ALTER TABLE public.member_fitness_goals
  ADD COLUMN metrics text[] NOT NULL DEFAULT '{}',
  ADD CONSTRAINT member_fitness_goal_metrics_valid CHECK (
    coalesce(array_ndims(metrics), 1) = 1
    AND cardinality(metrics) <= 6
    AND array_position(metrics, NULL) IS NULL
    AND metrics <@ ARRAY['energy','strength','endurance','body_measurement','weight','victory']::text[]
  );
GRANT INSERT (metrics), UPDATE (metrics) ON public.member_fitness_goals TO authenticated;
COMMIT;
