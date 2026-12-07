BEGIN;
CREATE FUNCTION public.guard_trybe_member_celebration()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
BEGIN
  IF TG_OP = 'UPDATE' THEN
    IF OLD.kind IN ('Achievement','Challenge') AND NEW.kind IS DISTINCT FROM OLD.kind THEN
      RAISE EXCEPTION 'Post type cannot be changed';
    END IF;
    IF (NEW.kind, NEW.visibility, NEW.audience, NEW.official, NEW.trybe, NEW.author_id, NEW.text, NEW.shared_content_kind, NEW.shared_content_id)
      IS NOT DISTINCT FROM (OLD.kind, OLD.visibility, OLD.audience, OLD.official, OLD.trybe, OLD.author_id, OLD.text, OLD.shared_content_kind, OLD.shared_content_id) THEN
      RETURN NEW;
    END IF;
  END IF;
  IF NEW.kind NOT IN ('Achievement','Challenge') THEN RETURN NEW; END IF;
  IF TG_OP = 'UPDATE' AND NEW.kind IS DISTINCT FROM OLD.kind THEN
    RAISE EXCEPTION 'Create a new celebration instead of changing an existing post';
  END IF;
  IF auth.uid() IS NULL OR NEW.author_id IS DISTINCT FROM auth.uid()
    OR NOT public.account_can_act(auth.uid(), true)
    OR NEW.visibility IS DISTINCT FROM 'private'
    OR NEW.audience IS DISTINCT FROM 'community'
    OR NEW.official IS DISTINCT FROM false
  THEN RAISE EXCEPTION 'Members-only post required'; END IF;
  IF NEW.kind = 'Achievement' AND (
    NEW.text IS DISTINCT FROM 'I reached a personal fitness milestone!'
    OR NEW.shared_content_kind IS NOT NULL OR NEW.shared_content_id IS NOT NULL
  ) THEN RAISE EXCEPTION 'Only a generic achievement message is allowed'; END IF;
  IF NEW.kind = 'Challenge' AND length(btrim(coalesce(NEW.text,''))) NOT BETWEEN 1 AND 2000
  THEN RAISE EXCEPTION 'Describe your challenge in 1–2000 characters'; END IF;
  RETURN NEW;
END;
$$;
REVOKE ALL ON FUNCTION public.guard_trybe_member_celebration() FROM PUBLIC, anon, authenticated;
CREATE TRIGGER guard_trybe_member_celebration
BEFORE INSERT OR UPDATE OF kind, visibility, audience, official, trybe, author_id, text, shared_content_kind, shared_content_id
ON public.posts FOR EACH ROW EXECUTE FUNCTION public.guard_trybe_member_celebration();
-- Achievement messages must not acquire photos through an alternate API.
CREATE FUNCTION public.guard_achievement_post_photo()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
BEGIN
  IF EXISTS (SELECT 1 FROM public.posts p WHERE p.id=NEW.post_id AND p.kind='Achievement')
  THEN RAISE EXCEPTION 'Generic achievement posts cannot include photos'; END IF;
  RETURN NEW;
END;
$$;
REVOKE ALL ON FUNCTION public.guard_achievement_post_photo() FROM PUBLIC,anon,authenticated;
CREATE TRIGGER guard_achievement_post_photo
BEFORE INSERT OR UPDATE OF post_id ON public.post_photos
FOR EACH ROW EXECUTE FUNCTION public.guard_achievement_post_photo();
COMMIT;
