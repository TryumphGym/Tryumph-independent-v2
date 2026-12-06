BEGIN;

ALTER TABLE public.posts
  ADD COLUMN shared_content_kind text,
  ADD COLUMN shared_content_id uuid,
  ADD CONSTRAINT post_shared_content_pair CHECK (
    (shared_content_kind IS NULL AND shared_content_id IS NULL)
    OR (shared_content_kind IS NOT NULL AND shared_content_id IS NOT NULL
        AND shared_content_kind IN ('workout', 'program', 'live'))
  );

CREATE FUNCTION public.guard_trybe_content_reference()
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
    WHEN 'program' THEN EXISTS (
      SELECT 1 FROM trainer_programs p
      JOIN program_editions e ON e.id = p.current_edition AND e.program_id = p.id
      WHERE p.id = NEW.shared_content_id AND p.builder_version = 2
        AND p.published AND NOT p.blocked AND e.review_status = 'approved')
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
REVOKE ALL ON FUNCTION public.guard_trybe_content_reference() FROM PUBLIC, anon, authenticated;
CREATE TRIGGER guard_trybe_content_reference
  BEFORE INSERT OR UPDATE OF shared_content_kind, shared_content_id ON public.posts
  FOR EACH ROW EXECUTE FUNCTION public.guard_trybe_content_reference();

COMMIT;
