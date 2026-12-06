BEGIN;

ALTER TABLE public.creator_trybe_publications
  ADD COLUMN scheduled_at timestamptz,
  ADD COLUMN schedule_confirm_public boolean NOT NULL DEFAULT false,
  ADD COLUMN schedule_error text CHECK (schedule_error IN ('eligibility', 'daily_limit')),
  ADD CHECK (scheduled_at IS NULL OR (published_at IS NULL AND schedule_error IS NULL));
CREATE INDEX creator_trybe_publications_due
  ON public.creator_trybe_publications (scheduled_at, id)
  WHERE scheduled_at IS NOT NULL AND published_at IS NULL;

CREATE FUNCTION public.persist_creator_trybe_publication(
  actor uuid, p_id uuid, p_body text, p_targets jsonb, p_publish boolean, p_confirm_public boolean,
  p_scheduled_at timestamptz
) RETURNS uuid LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_temp AS $$
DECLARE existing creator_trybe_publications%ROWTYPE;
        targets jsonb;
        member_name text;
        target_id text;
BEGIN
  IF actor IS NULL OR NOT trainer_is_eligible(actor, false) OR p_id IS NULL
    OR length(trim(COALESCE(p_body, ''))) NOT BETWEEN 1 AND 2000 OR p_publish IS NULL
    OR jsonb_typeof(p_targets) IS DISTINCT FROM 'array'
  THEN RAISE EXCEPTION 'Verified trainer and valid post required' USING ERRCODE = 'P0403'; END IF;
  IF p_scheduled_at IS NOT NULL AND (
    p_publish OR NOT isfinite(p_scheduled_at) OR p_scheduled_at <= clock_timestamp()
  ) THEN RAISE EXCEPTION 'Select a future publication date'; END IF;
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
  THEN RAISE EXCEPTION 'A selected Trybe or audience is unavailable' USING ERRCODE = 'P0403'; END IF;
  IF (p_publish OR p_scheduled_at IS NOT NULL) AND NOT COALESCE(p_confirm_public, false) AND EXISTS (
    SELECT 1 FROM jsonb_array_elements(targets) element WHERE element->>'audience' IN ('public', 'both')
  ) THEN RAISE EXCEPTION 'Confirm that this public content contains no exclusive material' USING ERRCODE = 'P0403'; END IF;

  IF p_publish AND (SELECT count(*) FROM posts WHERE author_id = actor
    AND created_at > now() - interval '1 day') + jsonb_array_length(targets) > 100
  THEN RAISE EXCEPTION 'Daily posting limit reached' USING ERRCODE = 'P0429'; END IF;
  IF NOT p_publish AND existing.id IS NULL AND (SELECT count(*) FROM creator_trybe_publications
    WHERE author_id = actor AND published_at IS NULL) >= 50
  THEN RAISE EXCEPTION 'Draft limit reached'; END IF;

  INSERT INTO creator_trybe_publications (id, author_id, body, targets, published_at, scheduled_at, schedule_confirm_public)
    VALUES (p_id, actor, trim(p_body), targets, CASE WHEN p_publish THEN now() END,
      p_scheduled_at, p_scheduled_at IS NOT NULL AND COALESCE(p_confirm_public, false))
  ON CONFLICT (id) DO UPDATE SET body = EXCLUDED.body, targets = EXCLUDED.targets,
    published_at = EXCLUDED.published_at, scheduled_at = EXCLUDED.scheduled_at,
    schedule_confirm_public = EXCLUDED.schedule_confirm_public, schedule_error = NULL, updated_at = now()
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

DROP FUNCTION public.list_creator_trybe_publications();
CREATE FUNCTION public.list_creator_trybe_publications()
RETURNS TABLE(id uuid, body text, targets jsonb, published_at timestamptz, placements jsonb, scheduled_at timestamptz, schedule_error text)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public, pg_temp AS $$
  SELECT c.id, c.body, c.targets, c.published_at, (
    SELECT COALESCE(jsonb_agg(jsonb_build_object('id', p.id, 'trybe', p.trybe, 'text', p.text,
      'audience', p.audience, 'editable', NOT p.is_hidden AND creator_may_publish_to_trybe(auth.uid(), p.trybe, p.audience))
      ORDER BY p.trybe), '[]')
    FROM posts p WHERE p.creator_publication_id = c.id AND p.author_id = auth.uid()
  ), c.scheduled_at, c.schedule_error
  FROM creator_trybe_publications c WHERE c.author_id = auth.uid()
  ORDER BY c.updated_at DESC, c.id LIMIT 50
$$;

CREATE OR REPLACE FUNCTION public.save_creator_trybe_publication(
  p_id uuid, p_body text, p_targets jsonb, p_publish boolean, p_confirm_public boolean
) RETURNS uuid LANGUAGE sql SECURITY DEFINER SET search_path = public, pg_temp AS $$
  SELECT persist_creator_trybe_publication(auth.uid(), p_id, p_body, p_targets,
    p_publish, p_confirm_public, NULL)
$$;

CREATE FUNCTION public.schedule_creator_trybe_publication(
  p_id uuid, p_body text, p_targets jsonb, p_confirm_public boolean, p_scheduled_at timestamptz
) RETURNS uuid LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_temp AS $$
BEGIN
  IF p_scheduled_at IS NULL THEN RAISE EXCEPTION 'Select a future publication date'; END IF;
  RETURN persist_creator_trybe_publication(auth.uid(), p_id, p_body, p_targets,
    false, p_confirm_public, p_scheduled_at);
END
$$;

CREATE FUNCTION public.cancel_creator_trybe_schedule(p_id uuid)
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_temp AS $$
DECLARE actor uuid := auth.uid();
BEGIN
  IF actor IS NULL THEN RAISE EXCEPTION 'Scheduled post unavailable'; END IF;
  PERFORM pg_advisory_xact_lock(hashtext('creator-post:' || actor));
  UPDATE creator_trybe_publications SET scheduled_at = NULL, schedule_confirm_public = false, updated_at = now()
    WHERE id = p_id AND author_id = actor AND scheduled_at IS NOT NULL AND published_at IS NULL;
  IF NOT FOUND AND NOT EXISTS (SELECT 1 FROM creator_trybe_publications
    WHERE id = p_id AND author_id = actor AND published_at IS NULL)
  THEN RAISE EXCEPTION 'Scheduled post unavailable'; END IF;
END
$$;

CREATE FUNCTION public.publish_next_creator_trybe_publication()
RETURNS boolean LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_temp AS $$
DECLARE candidate record;
        publication creator_trybe_publications%ROWTYPE;
BEGIN
  FOR candidate IN SELECT id, author_id FROM creator_trybe_publications
    WHERE scheduled_at <= clock_timestamp() AND published_at IS NULL
    ORDER BY scheduled_at, id LIMIT 25
  LOOP
    -- Match the lock order of manual draft edits: author first, publication second.
    IF NOT pg_try_advisory_xact_lock(hashtext('creator-post:' || candidate.author_id)) THEN CONTINUE; END IF;
    SELECT * INTO publication FROM creator_trybe_publications WHERE id = candidate.id
      AND scheduled_at <= clock_timestamp() AND published_at IS NULL FOR UPDATE;
    IF NOT FOUND THEN CONTINUE; END IF;
    BEGIN
      PERFORM persist_creator_trybe_publication(publication.author_id, publication.id,
        publication.body, publication.targets, true, publication.schedule_confirm_public, NULL);
    EXCEPTION
      WHEN SQLSTATE 'P0403' OR SQLSTATE 'P0429' THEN
        UPDATE creator_trybe_publications SET scheduled_at = NULL, schedule_confirm_public = false,
          schedule_error = CASE WHEN SQLSTATE = 'P0429' THEN 'daily_limit' ELSE 'eligibility' END,
          updated_at = now() WHERE id = publication.id;
    END;
    -- Release every group lock between publications, even when another Worker is running.
    RETURN true;
  END LOOP;
  RETURN false;
END
$$;

REVOKE ALL ON FUNCTION public.persist_creator_trybe_publication(uuid, uuid, text, jsonb, boolean, boolean, timestamptz),
  public.list_creator_trybe_publications(), public.schedule_creator_trybe_publication(uuid, text, jsonb, boolean, timestamptz),
  public.cancel_creator_trybe_schedule(uuid), public.publish_next_creator_trybe_publication()
  FROM PUBLIC, anon, authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.list_creator_trybe_publications(),
  public.schedule_creator_trybe_publication(uuid, text, jsonb, boolean, timestamptz),
  public.cancel_creator_trybe_schedule(uuid) TO authenticated;
GRANT EXECUTE ON FUNCTION public.publish_next_creator_trybe_publication() TO service_role;

INSERT INTO public.launch_schema_versions(version) VALUES ('0106_scheduled_creator_trybe_publications');
COMMIT;
