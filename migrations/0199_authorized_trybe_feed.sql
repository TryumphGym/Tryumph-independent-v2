BEGIN;

CREATE FUNCTION public.read_trybe_feed(
  p_owner uuid, p_feed text, p_page integer DEFAULT 0,
  p_audience text DEFAULT NULL, p_focus uuid DEFAULT NULL
)
RETURNS SETOF public.posts
LANGUAGE plpgsql STABLE SECURITY INVOKER SET search_path = '' AS $feed$
DECLARE viewer uuid := auth.uid(); followed jsonb;
BEGIN
  IF viewer IS DISTINCT FROM p_owner THEN
    RAISE EXCEPTION 'Trybe account changed' USING ERRCODE = '42501';
  END IF;
  IF p_feed IS NULL OR char_length(p_feed) NOT BETWEEN 1 AND 160
     OR p_page IS NULL OR p_page NOT BETWEEN 0 AND 1000
     OR (p_audience IS NOT NULL AND (
       p_feed NOT LIKE 'coach-%' OR p_audience NOT IN ('community','public','subscribers')
     ))
  THEN RAISE EXCEPTION 'Invalid Trybe feed request' USING ERRCODE = '22023'; END IF;

  IF viewer IS NOT NULL AND p_feed IN ('all','following') THEN
    SELECT p.extra->'followed' INTO followed FROM public.profiles p WHERE p.id=viewer;
    IF jsonb_typeof(followed) IS DISTINCT FROM 'array' THEN followed := '[]'::jsonb; END IF;
  END IF;

  -- The caller's RLS remains authoritative for each post, including membership,
  -- subscriber entitlement, photos and moderation. Feed choices only narrow it.
  RETURN QUERY
  SELECT p.*
  FROM public.posts p
  WHERE NOT p.is_hidden
    AND (p_focus IS NULL OR p.id=p_focus)
    AND CASE p_feed
      WHEN 'discover' THEN p.visibility='public' AND p.audience<>'subscribers'
      WHEN 'following' THEN viewer IS NOT NULL AND NOT p.official AND followed ? p.author_id::text
      WHEN 'all' THEN p.official OR p.trybe='official'
        OR public.can_see_trybe(p.trybe)
        OR (viewer IS NOT NULL AND (
          (NOT p.official AND followed ? p.author_id::text)
          OR (p.audience='subscribers' AND p.trybe='coach-'||p.author_id::text)
        ))
      ELSE p.trybe=p_feed
    END
    AND CASE p_audience
      WHEN 'community' THEN p.audience<>'subscribers'
      WHEN 'public' THEN p.visibility='public' AND p.audience<>'subscribers'
      WHEN 'subscribers' THEN p.audience IN ('subscribers','both') AND viewer IS NOT NULL
        AND (p.author_id=viewer OR public.creator_subscriber_post_access(p.author_id))
      ELSE true
    END
  ORDER BY p.is_pinned DESC,p.created_at DESC,p.id DESC
  LIMIT CASE WHEN p_focus IS NULL THEN 21 ELSE 1 END
  OFFSET CASE WHEN p_focus IS NULL THEN p_page*20 ELSE 0 END;
END;
$feed$;

REVOKE ALL ON FUNCTION public.read_trybe_feed(uuid,text,integer,text,uuid) FROM PUBLIC,anon,authenticated,service_role;
GRANT EXECUTE ON FUNCTION public.read_trybe_feed(uuid,text,integer,text,uuid) TO anon,authenticated;
COMMIT;
