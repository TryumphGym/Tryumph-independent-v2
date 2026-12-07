BEGIN;

ALTER TABLE public.discovery_categories
  DROP CONSTRAINT discovery_categories_group_name_check,
  ADD CONSTRAINT discovery_categories_group_name_check
    CHECK (group_name IN ('goal', 'life_stage', 'accessibility', 'body_area'));

-- Labels are selected by content authors and are not inferred from claims or member data.
INSERT INTO public.discovery_categories (id, group_name, label) VALUES
  ('body_full', 'body_area', 'Full body'),
  ('body_upper', 'body_area', 'Upper body'),
  ('body_lower', 'body_area', 'Lower body'),
  ('body_core', 'body_area', 'Core');

COMMIT;
