BEGIN;

CREATE TABLE public.live_sponsor_delivery_slots (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  session_id uuid NOT NULL,
  break_id uuid NOT NULL,
  campaign_id uuid NOT NULL REFERENCES public.live_sponsor_campaigns(campaign_id),
  trainer_id uuid NOT NULL,
  viewer_key text NOT NULL,
  creative_reference text NOT NULL,
  issued_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  impression_at timestamptz,
  completed_at timestamptz,
  FOREIGN KEY (session_id, break_id) REFERENCES public.live_class_water_breaks(session_id,id) ON DELETE CASCADE,
  UNIQUE (session_id, break_id, viewer_key),
  CHECK (completed_at IS NULL OR impression_at IS NOT NULL)
);
CREATE INDEX live_sponsor_delivery_campaign ON public.live_sponsor_delivery_slots(campaign_id);
CREATE INDEX live_sponsor_delivery_frequency ON public.live_sponsor_delivery_slots(campaign_id, viewer_key, issued_at);
CREATE INDEX live_sponsor_delivery_trainer ON public.live_sponsor_delivery_slots(trainer_id, issued_at);
ALTER TABLE public.live_sponsor_delivery_slots ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.live_sponsor_delivery_slots FROM PUBLIC, anon, authenticated, service_role;

CREATE FUNCTION tryumph_internal.live_sponsor_viewer_key(p_actor uuid)
RETURNS text LANGUAGE sql STABLE SECURITY DEFINER SET search_path = '' AS $$
  SELECT encode(sha256(convert_to(salt || ':live-sponsor:' || p_actor::text, 'UTF8')), 'hex')
  FROM public.discovery_privacy WHERE singleton;
$$;

CREATE FUNCTION tryumph_internal.live_sponsor_class(p_actor uuid, p_session uuid, p_break uuid)
RETURNS public.live_sessions LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE
  room public.live_sessions;
BEGIN
  IF public.live_class_chat_actor(p_actor, p_session) THEN RETURN NULL; END IF;
  SELECT * INTO room FROM public.live_sessions WHERE id = p_session;
  IF room.session_type <> 'scheduled' OR room.category ~* 'youth|homeschool|nutrition' OR NOT public.live_class_chat_visible(p_actor, room.trainer_id)
    OR public.creator_has_access(p_actor, room.trainer_id)
    OR EXISTS (SELECT 1 FROM public.subscriber_live_access
      WHERE session_id = p_session AND user_id = p_actor AND paid_rebooked_at IS NULL)
  THEN RETURN NULL; END IF;
  PERFORM 1 FROM public.trainer_live_sponsor_preferences
    WHERE trainer_id = room.trainer_id AND NOT opted_out FOR SHARE;
  IF NOT FOUND THEN RETURN NULL; END IF;
  PERFORM 1 FROM public.live_class_water_breaks
    WHERE session_id = p_session AND id = p_break AND resumed_at IS NULL
      AND started_at <= clock_timestamp() AND ends_at > clock_timestamp() FOR SHARE;
  IF NOT FOUND THEN RETURN NULL; END IF;
  RETURN room;
END;
$$;

CREATE FUNCTION public.issue_live_sponsor_slot(p_actor uuid, p_session uuid, p_break uuid)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE
  room public.live_sessions;
  viewer text := tryumph_internal.live_sponsor_viewer_key(p_actor);
  candidate record;
  slot public.live_sponsor_delivery_slots;
  break_end timestamptz;
  utc_day timestamptz := date_trunc('day', clock_timestamp() AT TIME ZONE 'UTC') AT TIME ZONE 'UTC';
BEGIN
  IF viewer IS NULL THEN RETURN NULL; END IF;
  room := tryumph_internal.live_sponsor_class(p_actor, p_session, p_break);
  IF room.id IS NULL THEN RETURN NULL; END IF;
  SELECT ends_at INTO break_end FROM public.live_class_water_breaks WHERE session_id=p_session AND id=p_break;
  PERFORM pg_advisory_xact_lock(hashtextextended('live-sponsor:' || p_session::text || ':' || p_break::text || ':' || viewer, 0));
  SELECT * INTO slot FROM public.live_sponsor_delivery_slots
    WHERE session_id = p_session AND break_id = p_break AND viewer_key = viewer;
  FOR candidate IN
    SELECT c.*, creative.reference AS creative_reference, base.title, base.creative_url, base.creative_type
    FROM public.live_sponsor_campaigns c JOIN public.water_break_campaigns base ON base.id = c.campaign_id
    CROSS JOIN LATERAL (
      SELECT encode(sha256(convert_to(jsonb_build_array(
        base.title, base.creative_url, base.destination_url, base.creative_type
      )::text, 'UTF8')), 'hex') AS reference
    ) creative
    WHERE c.enabled AND c.creative_approved AND c.sponsor_eligible
      AND c.starts_at <= clock_timestamp() AND c.ends_at > clock_timestamp()
      AND (c.scope = 'platform' OR (c.scope = 'class' AND c.class_id = p_session)
        OR (c.scope = 'trainer' AND c.trainer_id = room.trainer_id)
        OR (c.scope = 'category' AND c.category = room.category))
      AND (slot.id IS NULL OR (slot.campaign_id = c.campaign_id AND slot.creative_reference = creative.reference))
    ORDER BY CASE c.scope WHEN 'class' THEN 1 WHEN 'trainer' THEN 2 WHEN 'category' THEN 3 ELSE 4 END, c.campaign_id
    FOR UPDATE OF c
  LOOP
    IF least(break_end, candidate.ends_at) <= clock_timestamp() +
      make_interval(secs => coalesce(candidate.video_seconds, 5) + 1)
    THEN CONTINUE; END IF;
    IF slot.id IS NULL THEN
      IF (SELECT count(*) FROM public.live_sponsor_delivery_slots WHERE campaign_id = candidate.campaign_id)
        >= candidate.max_impressions OR
        (SELECT count(*) FROM public.live_sponsor_delivery_slots WHERE campaign_id = candidate.campaign_id
          AND viewer_key = viewer AND issued_at >= utc_day) >= candidate.viewer_daily_cap
      THEN CONTINUE; END IF;
      INSERT INTO public.live_sponsor_delivery_slots
        (session_id, break_id, campaign_id, trainer_id, viewer_key, creative_reference)
      VALUES (p_session, p_break, candidate.campaign_id, room.trainer_id, viewer, candidate.creative_reference)
      RETURNING * INTO slot;
    END IF;
    RETURN jsonb_build_object(
      'id', slot.id, 'title', candidate.title, 'url', candidate.creative_url, 'kind', candidate.creative_type,
      'durationSeconds', coalesce(candidate.video_seconds, 5),
      'expiresAt', least(break_end, candidate.ends_at)
    );
  END LOOP;
  RETURN NULL;
END;
$$;

CREATE FUNCTION public.record_live_sponsor_delivery(
  p_actor uuid, p_session uuid, p_break uuid, p_slot uuid, p_event text
) RETURNS boolean LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE
  room public.live_sessions;
  slot public.live_sponsor_delivery_slots;
  required_seconds integer;
BEGIN
  IF p_event IS NULL OR p_event NOT IN ('impression', 'complete') THEN RETURN false; END IF;
  room := tryumph_internal.live_sponsor_class(p_actor, p_session, p_break);
  IF room.id IS NULL THEN RETURN false; END IF;
  SELECT * INTO slot FROM public.live_sponsor_delivery_slots
    WHERE id = p_slot AND session_id = p_session AND break_id = p_break
      AND trainer_id = room.trainer_id AND viewer_key = tryumph_internal.live_sponsor_viewer_key(p_actor)
    FOR UPDATE;
  IF NOT FOUND THEN RETURN false; END IF;
  SELECT coalesce(c.video_seconds, 5) INTO required_seconds
    FROM public.live_sponsor_campaigns c
    JOIN public.water_break_campaigns base ON base.id = c.campaign_id
    WHERE c.campaign_id = slot.campaign_id AND slot.creative_reference = encode(sha256(convert_to(
      jsonb_build_array(base.title, base.creative_url, base.destination_url, base.creative_type)::text,
      'UTF8')), 'hex')
      AND c.enabled AND c.creative_approved AND c.sponsor_eligible
      AND c.starts_at <= clock_timestamp() AND c.ends_at > clock_timestamp() FOR SHARE OF c;
  IF NOT FOUND OR NOT EXISTS (SELECT 1 FROM public.live_class_water_breaks
    WHERE session_id=p_session AND id=p_break AND ends_at>clock_timestamp() AND resumed_at IS NULL)
  THEN RETURN false; END IF;
  IF p_event = 'impression' AND clock_timestamp() >= slot.issued_at + interval '2 seconds' THEN
    UPDATE public.live_sponsor_delivery_slots SET impression_at = coalesce(impression_at, clock_timestamp()) WHERE id = p_slot;
    RETURN true;
  END IF;
  IF p_event = 'complete' AND slot.impression_at IS NOT NULL
    AND clock_timestamp() >= slot.issued_at + make_interval(secs => required_seconds)
  THEN
    UPDATE public.live_sponsor_delivery_slots SET completed_at = coalesce(completed_at, clock_timestamp()) WHERE id = p_slot;
    RETURN true;
  END IF;
  RETURN false;
END;
$$;

REVOKE ALL ON FUNCTION tryumph_internal.live_sponsor_viewer_key(uuid),
  tryumph_internal.live_sponsor_class(uuid,uuid,uuid),
  public.issue_live_sponsor_slot(uuid,uuid,uuid),
  public.record_live_sponsor_delivery(uuid,uuid,uuid,uuid,text) FROM PUBLIC, anon, authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.issue_live_sponsor_slot(uuid,uuid,uuid),
  public.record_live_sponsor_delivery(uuid,uuid,uuid,uuid,text) TO service_role;

COMMIT;
