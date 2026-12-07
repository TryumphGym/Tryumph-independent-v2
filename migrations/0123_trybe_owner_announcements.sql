BEGIN;

CREATE FUNCTION public.guard_trybe_owner_announcement()
RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_temp AS $$
DECLARE actor uuid := auth.uid();
BEGIN
  IF TG_OP = 'UPDATE' THEN
    IF OLD.kind = 'Trybe announcement' AND NEW.kind IS DISTINCT FROM OLD.kind THEN
      RAISE EXCEPTION 'Trybe announcement type cannot be changed';
    END IF;
    IF (NEW.kind, NEW.visibility, NEW.audience, NEW.official, NEW.trybe, NEW.author_id, NEW.text)
       IS NOT DISTINCT FROM
       (OLD.kind, OLD.visibility, OLD.audience, OLD.official, OLD.trybe, OLD.author_id, OLD.text) THEN
      RETURN NEW;
    END IF;
  END IF;
  IF NEW.kind IS DISTINCT FROM 'Trybe announcement' THEN RETURN NEW; END IF;

  IF actor IS NULL OR NEW.author_id IS DISTINCT FROM actor OR NOT account_can_act(actor, true)
  THEN RAISE EXCEPTION 'Only the Trybe owner can publish an announcement'; END IF;

  IF NEW.trybe <> 'coach-' || actor::text OR NOT trainer_is_eligible(actor, false) THEN
    PERFORM 1 FROM trybes
      WHERE id = NEW.trybe AND kind = 'member' AND owner_id = actor FOR SHARE;
    IF NOT FOUND THEN RAISE EXCEPTION 'Only the Trybe owner can publish an announcement'; END IF;
  END IF;

  IF NEW.visibility IS DISTINCT FROM 'private' OR NEW.audience IS DISTINCT FROM 'community'
    OR NEW.official IS DISTINCT FROM false
    OR length(trim(COALESCE(NEW.text, ''))) NOT BETWEEN 1 AND 2000
  THEN RAISE EXCEPTION 'Trybe announcements must contain a message for members'; END IF;

  RETURN NEW;
END;
$$;

REVOKE ALL ON FUNCTION public.guard_trybe_owner_announcement() FROM PUBLIC, anon, authenticated;
CREATE TRIGGER guard_trybe_owner_announcement
  BEFORE INSERT OR UPDATE OF kind, visibility, audience, official, trybe, author_id, text
  ON public.posts FOR EACH ROW EXECUTE FUNCTION public.guard_trybe_owner_announcement();

COMMIT;
