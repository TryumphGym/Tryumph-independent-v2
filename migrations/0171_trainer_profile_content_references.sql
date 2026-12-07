BEGIN;
ALTER TABLE public.posts DROP CONSTRAINT post_shared_content_pair;
ALTER TABLE public.posts ADD CONSTRAINT post_shared_content_pair CHECK (
 (shared_content_kind IS NULL AND shared_content_id IS NULL) OR
 (shared_content_kind IS NOT NULL AND shared_content_id IS NOT NULL AND shared_content_kind IN ('workout','program','live','trainer'))
);
CREATE OR REPLACE FUNCTION public.guard_trybe_content_reference()
RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_temp AS $$
BEGIN
  IF TG_OP = 'UPDATE' THEN
    IF (NEW.shared_content_kind, NEW.shared_content_id)
        IS DISTINCT FROM (OLD.shared_content_kind, OLD.shared_content_id) THEN
      RAISE EXCEPTION 'Shared content references cannot be edited';
    END IF;
    RETURN NEW;
  END IF;
  IF NEW.shared_content_kind IS NULL THEN RETURN NEW; END IF;
  IF NOT (CASE NEW.shared_content_kind
    WHEN 'workout' THEN EXISTS (
      SELECT 1 FROM public_workout_catalog
      WHERE id = NEW.shared_content_id AND access_scope = 'public')
    WHEN 'trainer' THEN EXISTS (SELECT 1 FROM public.profiles p WHERE p.id=NEW.shared_content_id AND p.role='trainer' AND public.trainer_is_eligible(p.id,false))
    WHEN 'program' THEN EXISTS (SELECT 1 FROM public.discoverable_programs p WHERE p.id=NEW.shared_content_id)
    WHEN 'live' THEN EXISTS (
      SELECT 1 FROM discoverable_lives l
      WHERE l.id = NEW.shared_content_id AND l.session_type = 'scheduled'
        AND l.starts_at + l.minutes * interval '1 minute' > now())
    ELSE false
  END) THEN
    RAISE EXCEPTION 'Content is unavailable for sharing';
  END IF;
  RETURN NEW;
END;
$$;

REVOKE ALL ON FUNCTION public.guard_trybe_content_reference() FROM PUBLIC,anon,authenticated;
COMMIT;
