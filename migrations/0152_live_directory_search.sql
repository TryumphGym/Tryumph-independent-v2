BEGIN;
-- Reuse the existing invoker-secured public listing; do not expose reservations,
-- participants, capacity estimates, private classes, payment or attendance data.
CREATE FUNCTION public.search_live_directory(
 p_query text DEFAULT '',p_state text DEFAULT 'all',p_max_minutes integer DEFAULT 0,
 p_tags text[] DEFAULT '{}',p_trainer uuid DEFAULT NULL,
 p_from timestamptz DEFAULT NULL,p_until timestamptz DEFAULT NULL,
 p_class uuid DEFAULT NULL,p_page integer DEFAULT 0
)
RETURNS SETOF public.discoverable_lives
LANGUAGE plpgsql STABLE SECURITY INVOKER SET search_path='' AS $$
BEGIN
 IF p_query IS NULL OR char_length(p_query)>100
 OR p_state IS NULL OR p_state NOT IN ('all','scheduled','live')
 OR p_max_minutes IS NULL OR p_max_minutes NOT IN (0,15,30,45,60)
 OR p_tags IS NULL OR cardinality(p_tags)>32 OR array_position(p_tags,NULL) IS NOT NULL
 OR p_page IS NULL OR p_page NOT BETWEEN 0 AND 1000
 OR ((p_from IS NULL)<>(p_until IS NULL))
 OR (p_from IS NOT NULL AND (NOT isfinite(p_from) OR NOT isfinite(p_until) OR p_until<=p_from OR p_until-p_from>interval '2 days'))
 THEN RAISE EXCEPTION 'Invalid live directory filters' USING ERRCODE='22023'; END IF;
 RETURN QUERY SELECT l.* FROM public.discoverable_lives l
 WHERE l.status IN ('scheduled','live')
 AND l.starts_at IS NOT NULL AND l.minutes>0
 AND l.starts_at+l.minutes*interval '1 minute'>now()
 AND (p_class IS NULL OR (l.id=p_class AND l.session_type='scheduled'))
 AND (p_trainer IS NULL OR l.trainer_id=p_trainer)
 AND (p_state='all' OR l.status=p_state)
 AND (p_max_minutes=0 OR l.minutes<=p_max_minutes)
 AND (cardinality(p_tags)=0 OR l.discovery_focus_tags @> p_tags)
 AND (p_from IS NULL OR (l.starts_at>=p_from AND l.starts_at<p_until))
 AND (btrim(p_query)='' OR strpos(lower(coalesce(l.title,'')),lower(btrim(p_query)))>0
 OR strpos(lower(coalesce(l.trainer_name,'')),lower(btrim(p_query)))>0
 OR strpos(lower(coalesce(l.category,'')),lower(btrim(p_query)))>0)
 ORDER BY l.starts_at,l.id LIMIT 25 OFFSET p_page*24;
END;
$$;
REVOKE ALL ON FUNCTION public.search_live_directory(text,text,integer,text[],uuid,timestamptz,timestamptz,uuid,integer) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.search_live_directory(text,text,integer,text[],uuid,timestamptz,timestamptz,uuid,integer) TO anon,authenticated;
COMMIT;
