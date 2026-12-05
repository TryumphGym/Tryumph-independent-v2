BEGIN;

CREATE TABLE public.creator_trybe_publications (
  id uuid PRIMARY KEY,
  author_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  body text NOT NULL CHECK (length(body) BETWEEN 1 AND 2000),
  targets jsonb NOT NULL CHECK (jsonb_typeof(targets) = 'array'),
  published_at timestamptz,
  updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX creator_trybe_publications_owner_recent ON public.creator_trybe_publications (author_id, updated_at DESC);
ALTER TABLE public.creator_trybe_publications ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.creator_trybe_publications FROM PUBLIC, anon, authenticated, service_role;

ALTER TABLE public.posts ADD COLUMN creator_publication_id uuid
  REFERENCES public.creator_trybe_publications(id) ON DELETE SET NULL;
CREATE UNIQUE INDEX creator_trybe_one_post_per_placement
  ON public.posts (creator_publication_id, trybe) WHERE creator_publication_id IS NOT NULL;

CREATE FUNCTION public.guard_creator_publication_id() RETURNS trigger
LANGUAGE plpgsql SET search_path = public, pg_temp AS $$
BEGIN
  IF current_user IN ('anon', 'authenticated') AND (
    (TG_OP = 'INSERT' AND NEW.creator_publication_id IS NOT NULL)
    OR (TG_OP = 'UPDATE' AND (NEW.creator_publication_id IS DISTINCT FROM OLD.creator_publication_id
      OR (OLD.creator_publication_id IS NOT NULL AND NEW.visibility IS DISTINCT FROM OLD.visibility)))
  ) THEN RAISE EXCEPTION 'Publication placements are server managed'; END IF;
  RETURN NEW;
END
$$;
CREATE TRIGGER creator_post_placement_identity BEFORE INSERT OR UPDATE OF creator_publication_id, visibility
  ON public.posts FOR EACH ROW EXECUTE FUNCTION public.guard_creator_publication_id();

CREATE OR REPLACE FUNCTION public.guard_trybe_post()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_temp AS $$
BEGIN
  IF current_setting('role', true) = 'authenticated' THEN
    IF NEW.visibility = 'public' AND (TG_OP = 'INSERT' OR NEW.visibility IS DISTINCT FROM OLD.visibility)
      AND NOT (NEW.official AND NEW.trybe = 'official' AND has_role(auth.uid(), 'admin'))
      AND NOT (NEW.trybe = 'coach-' || auth.uid()::text AND EXISTS (
        SELECT 1 FROM profiles WHERE id = auth.uid() AND role = 'trainer'))
      AND NOT (NEW.creator_publication_id IS NOT NULL AND EXISTS (
        SELECT 1 FROM creator_trybe_publications c
        JOIN trybes t ON t.id = NEW.trybe AND t.owner_id = c.author_id
        WHERE c.id = NEW.creator_publication_id AND c.author_id = auth.uid()
          AND t.kind = 'member' AND t.admission_mode = 'public'
      ))
    THEN RAISE EXCEPTION 'Only leaders publish public posts'; END IF;
    IF TG_OP = 'INSERT' AND (NEW.is_hidden OR NEW.is_pinned)
    THEN RAISE EXCEPTION 'Moderation flags are server managed'; END IF;
    IF TG_OP = 'UPDATE' AND (NEW.trybe, NEW.author_id) IS DISTINCT FROM (OLD.trybe, OLD.author_id)
    THEN RAISE EXCEPTION 'Cannot reassign a post'; END IF;
    SELECT name INTO NEW.author_name FROM profiles WHERE id = NEW.author_id;
  END IF;
  RETURN NEW;
END
$$;

CREATE FUNCTION public.creator_may_publish_to_trybe(p_actor uuid, p_trybe text, p_audience text)
RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public, pg_temp AS $$
  SELECT p_actor IS NOT NULL AND trainer_is_eligible(p_actor, false) AND CASE p_audience
    WHEN 'community' THEN p_trybe = 'coach-' || p_actor::text OR
      (p_trybe NOT IN ('all', 'discover', 'official', 'announcements') AND
        (trybe_allows_direct_join(p_trybe) OR p_trybe = 'g-postpartum'
          OR EXISTS (SELECT 1 FROM trybes WHERE id = p_trybe AND kind = 'member')) AND
        (EXISTS (SELECT 1 FROM trybe_memberships WHERE trybe_id = p_trybe AND user_id = p_actor)
          OR EXISTS (SELECT 1 FROM trybes WHERE id = p_trybe AND owner_id = p_actor AND kind = 'member')))
    WHEN 'public' THEN p_trybe = 'coach-' || p_actor::text OR (
      p_trybe NOT LIKE 'coach-%' AND p_trybe NOT IN ('all', 'discover', 'official', 'announcements',
        'g-postpartum', 'g-lowimpact', 'g-beginner', 'g-parents') AND EXISTS (
        SELECT 1 FROM trybes WHERE id = p_trybe AND owner_id = p_actor
          AND kind = 'member' AND admission_mode = 'public'
      )
    )
    WHEN 'subscribers' THEN p_trybe = 'coach-' || p_actor::text AND creator_can_sell(p_actor)
    WHEN 'both' THEN p_trybe = 'coach-' || p_actor::text AND creator_can_sell(p_actor)
    ELSE false
  END
$$;

CREATE FUNCTION public.my_creator_trybe_targets()
RETURNS TABLE(trybe_id text, name text, public_allowed boolean, subscribers_allowed boolean)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public, pg_temp AS $$
  WITH candidate AS (
    SELECT 'coach-' || auth.uid()::text AS target WHERE auth.uid() IS NOT NULL
    UNION SELECT m.trybe_id FROM trybe_memberships m WHERE m.user_id = auth.uid()
    UNION SELECT t.id FROM trybes t WHERE t.kind = 'member' AND t.owner_id = auth.uid()
  )
  SELECT c.target, COALESCE(t.name, CASE WHEN c.target = 'coach-' || auth.uid()::text THEN 'Your trainer Trybe' END),
    creator_may_publish_to_trybe(auth.uid(), c.target, 'public'),
    creator_may_publish_to_trybe(auth.uid(), c.target, 'subscribers')
  FROM candidate c LEFT JOIN trybes t ON t.id = c.target
  WHERE creator_may_publish_to_trybe(auth.uid(), c.target, 'community')
  ORDER BY (c.target = 'coach-' || auth.uid()::text) DESC, c.target
$$;

CREATE FUNCTION public.save_creator_trybe_publication(
  p_id uuid, p_body text, p_targets jsonb, p_publish boolean, p_confirm_public boolean
) RETURNS uuid LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_temp AS $$
DECLARE actor uuid := auth.uid();
        existing creator_trybe_publications%ROWTYPE;
        targets jsonb;
        member_name text;
        target_id text;
BEGIN
  IF actor IS NULL OR NOT trainer_is_eligible(actor, false) OR p_id IS NULL
    OR length(trim(COALESCE(p_body, ''))) NOT BETWEEN 1 AND 2000 OR p_publish IS NULL
    OR jsonb_typeof(p_targets) IS DISTINCT FROM 'array'
  THEN RAISE EXCEPTION 'Verified trainer and valid post required'; END IF;
  IF jsonb_array_length(p_targets) NOT BETWEEN 1 AND 12 OR EXISTS (
    SELECT 1 FROM jsonb_array_elements(p_targets) element
    WHERE jsonb_typeof(element) <> 'object' OR jsonb_typeof(element->'trybe') IS DISTINCT FROM 'string'
      OR length(element->>'trybe') NOT BETWEEN 2 AND 120
      OR jsonb_typeof(element->'audience') IS DISTINCT FROM 'string'
      OR element->>'audience' NOT IN ('community', 'public', 'subscribers', 'both')
  ) OR (SELECT count(DISTINCT element->>'trybe') FROM jsonb_array_elements(p_targets) element)
    <> jsonb_array_length(p_targets)
  THEN RAISE EXCEPTION 'Select one to twelve distinct Trybes and valid audiences'; END IF;
  SELECT jsonb_agg(jsonb_build_object('trybe', element->>'trybe', 'audience', element->>'audience')
    ORDER BY element->>'trybe') INTO targets FROM jsonb_array_elements(p_targets) element;

  PERFORM pg_advisory_xact_lock(hashtext('creator-post:' || actor));
  SELECT * INTO existing FROM creator_trybe_publications WHERE id = p_id FOR UPDATE;
  IF FOUND AND existing.author_id <> actor THEN RAISE EXCEPTION 'Post unavailable'; END IF;
  IF existing.published_at IS NOT NULL THEN
    IF p_publish AND existing.body = trim(p_body) AND existing.targets = targets THEN RETURN p_id; END IF;
    RAISE EXCEPTION 'Use placement edits for a published post';
  END IF;
  FOR target_id IN SELECT element->>'trybe' FROM jsonb_array_elements(targets) element ORDER BY 1 LOOP
    PERFORM pg_advisory_xact_lock(hashtextextended('trybe-admission-mode:' || target_id, 0));
  END LOOP;
  IF EXISTS (SELECT 1 FROM jsonb_array_elements(targets) element
    WHERE NOT COALESCE(creator_may_publish_to_trybe(actor, element->>'trybe', element->>'audience'), false))
  THEN RAISE EXCEPTION 'A selected Trybe or audience is unavailable'; END IF;
  IF p_publish AND NOT COALESCE(p_confirm_public, false) AND EXISTS (
    SELECT 1 FROM jsonb_array_elements(targets) element WHERE element->>'audience' IN ('public', 'both')
  ) THEN RAISE EXCEPTION 'Confirm that this public content contains no exclusive material'; END IF;

  IF p_publish AND (SELECT count(*) FROM posts WHERE author_id = actor
    AND created_at > now() - interval '1 day') + jsonb_array_length(targets) > 100
  THEN RAISE EXCEPTION 'Daily posting limit reached'; END IF;
  IF NOT p_publish AND existing.id IS NULL AND (SELECT count(*) FROM creator_trybe_publications
    WHERE author_id = actor AND published_at IS NULL) >= 50
  THEN RAISE EXCEPTION 'Draft limit reached'; END IF;

  INSERT INTO creator_trybe_publications (id, author_id, body, targets, published_at)
    VALUES (p_id, actor, trim(p_body), targets, CASE WHEN p_publish THEN now() END)
  ON CONFLICT (id) DO UPDATE SET body = EXCLUDED.body, targets = EXCLUDED.targets,
    published_at = EXCLUDED.published_at, updated_at = now()
  WHERE creator_trybe_publications.author_id = actor
  RETURNING creator_trybe_publications.id INTO target_id;
  IF NOT FOUND THEN RAISE EXCEPTION 'Post unavailable'; END IF;
  IF NOT p_publish THEN RETURN p_id; END IF;

  SELECT name INTO member_name FROM profiles WHERE id = actor;
  INSERT INTO posts (author_id, author_name, trybe, kind, text, visibility, audience, creator_publication_id)
  SELECT actor, member_name, element->>'trybe', 'Post', trim(p_body),
    CASE WHEN element->>'audience' IN ('public', 'both') THEN 'public' ELSE 'private' END,
    element->>'audience', p_id
  FROM jsonb_array_elements(targets) element;
  RETURN p_id;
END
$$;

CREATE FUNCTION public.list_creator_trybe_publications()
RETURNS TABLE(id uuid, body text, targets jsonb, published_at timestamptz, placements jsonb)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public, pg_temp AS $$
  SELECT c.id, c.body, c.targets, c.published_at, (
    SELECT COALESCE(jsonb_agg(jsonb_build_object('id', p.id, 'trybe', p.trybe, 'text', p.text,
      'audience', p.audience, 'editable', NOT p.is_hidden AND creator_may_publish_to_trybe(auth.uid(), p.trybe, p.audience))
      ORDER BY p.trybe), '[]')
    FROM posts p WHERE p.creator_publication_id = c.id AND p.author_id = auth.uid()
  )
  FROM creator_trybe_publications c WHERE c.author_id = auth.uid()
  ORDER BY c.updated_at DESC, c.id LIMIT 50
$$;

CREATE FUNCTION public.edit_creator_trybe_placements(
  p_id uuid, p_post uuid, p_body text, p_confirm_public boolean
) RETURNS integer LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_temp AS $$
DECLARE actor uuid := auth.uid();
        eligible uuid[];
        target text;
        changed integer;
BEGIN
  IF actor IS NULL OR NOT trainer_is_eligible(actor, false)
    OR length(trim(COALESCE(p_body, ''))) NOT BETWEEN 1 AND 2000
  THEN RAISE EXCEPTION 'Verified trainer and valid post required'; END IF;
  PERFORM pg_advisory_xact_lock(hashtext('creator-post:' || actor));
  IF NOT EXISTS (SELECT 1 FROM creator_trybe_publications
    WHERE id = p_id AND author_id = actor AND published_at IS NOT NULL)
  THEN RAISE EXCEPTION 'Post unavailable'; END IF;
  -- Take post row locks before the group lock, as the moderation workflow does.
  PERFORM 1 FROM posts WHERE creator_publication_id = p_id AND (p_post IS NULL OR id = p_post)
    AND author_id = actor ORDER BY id FOR UPDATE;
  FOR target IN SELECT DISTINCT p.trybe FROM posts p WHERE p.creator_publication_id = p_id
    AND (p_post IS NULL OR p.id = p_post) AND p.author_id = actor ORDER BY 1 LOOP
    PERFORM pg_advisory_xact_lock(hashtextextended('trybe-admission-mode:' || target, 0));
  END LOOP;

  SELECT array_agg(p.id) INTO eligible FROM posts p WHERE p.creator_publication_id = p_id
    AND p.author_id = actor AND NOT p.is_hidden AND (p_post IS NULL OR p.id = p_post)
    AND creator_may_publish_to_trybe(actor, p.trybe, p.audience);
  IF eligible IS NULL THEN RAISE EXCEPTION 'No authorized placements can be edited'; END IF;
  IF NOT COALESCE(p_confirm_public, false) AND EXISTS (
    SELECT 1 FROM posts WHERE id = ANY(eligible) AND visibility = 'public'
  ) THEN RAISE EXCEPTION 'Confirm that this public content contains no exclusive material'; END IF;
  UPDATE posts SET text = trim(p_body) WHERE id = ANY(eligible) AND text IS DISTINCT FROM trim(p_body);
  GET DIAGNOSTICS changed = ROW_COUNT;
  UPDATE creator_trybe_publications SET updated_at = now() WHERE id = p_id AND author_id = actor;
  RETURN changed;
END
$$;

REVOKE ALL ON FUNCTION public.guard_creator_publication_id(),
  public.creator_may_publish_to_trybe(uuid, text, text), public.my_creator_trybe_targets(),
  public.save_creator_trybe_publication(uuid, text, jsonb, boolean, boolean),
  public.list_creator_trybe_publications(), public.edit_creator_trybe_placements(uuid, uuid, text, boolean)
  FROM PUBLIC, anon, authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.my_creator_trybe_targets(),
  public.save_creator_trybe_publication(uuid, text, jsonb, boolean, boolean),
  public.list_creator_trybe_publications(), public.edit_creator_trybe_placements(uuid, uuid, text, boolean)
  TO authenticated;

INSERT INTO public.launch_schema_versions(version) VALUES ('0104_creator_multi_trybe_publishing');
COMMIT;
