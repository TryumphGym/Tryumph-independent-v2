BEGIN;

CREATE FUNCTION public.issue_spotlight_placement(p_actor uuid,p_surface text)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE viewer text := tryumph_internal.spotlight_viewer(p_actor);
  day date := (clock_timestamp() AT TIME ZONE 'UTC')::date;
  slot public.spotlight_exposures;
  candidate record;
  target text := CASE p_surface
    WHEN 'trainers' THEN 'profile' WHEN 'programs' THEN 'program' WHEN 'live' THEN 'live'
  END;
BEGIN
  IF target IS NULL OR viewer IS NULL OR NOT public.account_can_act(p_actor, false) THEN RETURN NULL; END IF;
  PERFORM pg_advisory_xact_lock(hashtextextended('spotlight:' || viewer, 0));
  SELECT * INTO slot FROM public.spotlight_exposures WHERE viewer_key = viewer AND utc_day = day;
  FOR candidate IN
    SELECT p.campaign_id, p.reviewed_at, c.target_id, c.target_type, t.title, p.ends_at
    FROM public.spotlight_placements p JOIN public.spotlight_campaigns c ON c.id = p.campaign_id
    CROSS JOIN LATERAL (SELECT tryumph_internal.spotlight_title(c) AS title) t
    WHERE (c.target_type=target OR (p_surface='trainers' AND c.target_type='workout')) AND p.enabled AND c.updated_at = p.reviewed_at AND c.trainer_id <> p_actor
      AND public.live_class_chat_visible(p_actor, c.trainer_id) AND t.title IS NOT NULL
      AND p.starts_at <= clock_timestamp() AND p.ends_at > clock_timestamp()
      AND ((slot.id IS NULL AND p.issued < p.impression_limit)
        OR (slot.campaign_id = p.campaign_id AND slot.reviewed_at = p.reviewed_at AND NOT slot.seen
            AND slot.issued_at + interval '10 minutes' > clock_timestamp()))
    ORDER BY p.issued, p.campaign_id
    LIMIT 1 FOR UPDATE OF p
  LOOP
    IF slot.id IS NULL THEN
      INSERT INTO public.spotlight_exposures (campaign_id, reviewed_at, viewer_key, utc_day)
      VALUES (candidate.campaign_id, candidate.reviewed_at, viewer, day) RETURNING * INTO slot;
      UPDATE public.spotlight_placements SET issued = issued + 1 WHERE campaign_id = candidate.campaign_id;
    END IF;
    RETURN jsonb_build_object('id', slot.id, 'title', candidate.title, 'type', candidate.target_type,
      'targetId', candidate.target_id, 'expiresAt', least(candidate.ends_at,
        slot.issued_at + interval '10 minutes', (day + 1)::timestamp AT TIME ZONE 'UTC'));
  END LOOP;
  RETURN NULL;
END;
$$;

-- Preserve the original service contract for the legacy trainer directory.
CREATE OR REPLACE FUNCTION public.issue_spotlight_placement(p_actor uuid)
RETURNS jsonb LANGUAGE sql SECURITY DEFINER SET search_path = '' AS $$
  SELECT public.issue_spotlight_placement(p_actor,'trainers')
$$;

REVOKE ALL ON FUNCTION public.issue_spotlight_placement(uuid,text)
  FROM PUBLIC,anon,authenticated,service_role;
GRANT EXECUTE ON FUNCTION public.issue_spotlight_placement(uuid,text) TO service_role;
COMMIT;
