BEGIN;

-- An explicit trainer-selected modification. Low-impact and free-text labels
-- do not imply a workout contains no jumping.
INSERT INTO public.discovery_categories (id, group_name, label)
VALUES ('no_jumping', 'accessibility', 'No jumping');

COMMIT;
