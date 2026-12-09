BEGIN;
CREATE TABLE public.spotlight_placements (
  campaign_id uuid PRIMARY KEY REFERENCES public.spotlight_campaigns(id),
  reviewed_at timestamptz NOT NULL,
  starts_at timestamptz NOT NULL,
  ends_at timestamptz NOT NULL,
  impression_limit integer NOT NULL CHECK (impression_limit BETWEEN 1 AND 1000000),
  enabled boolean NOT NULL,
  issued integer NOT NULL DEFAULT 0,
  impressions integer NOT NULL DEFAULT 0,
  clicks integer NOT NULL DEFAULT 0,
  CHECK (isfinite(starts_at) AND isfinite(ends_at)
    AND ends_at > starts_at AND ends_at <= starts_at + interval '30 days')
);

CREATE TABLE public.spotlight_exposures (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  campaign_id uuid NOT NULL REFERENCES public.spotlight_placements(campaign_id),
  reviewed_at timestamptz NOT NULL,
  viewer_key text NOT NULL,
  utc_day date NOT NULL,
  issued_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  seen boolean NOT NULL DEFAULT false,
  opened boolean NOT NULL DEFAULT false,
  UNIQUE (viewer_key, utc_day)
);
CREATE INDEX spotlight_exposures_retention ON public.spotlight_exposures(utc_day);
ALTER TABLE public.spotlight_placements ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.spotlight_exposures ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.spotlight_placements, public.spotlight_exposures
  FROM PUBLIC, anon, authenticated, service_role;

-- A caller cannot recreate a previous review revision by supplying updated_at.
CREATE FUNCTION tryumph_internal.advance_spotlight_revision()
RETURNS trigger LANGUAGE plpgsql SET search_path = '' AS $$
BEGIN
  NEW.updated_at := greatest(clock_timestamp(), OLD.updated_at + interval '1 microsecond');
  RETURN NEW;
END;
$$;
CREATE TRIGGER advance_spotlight_revision BEFORE UPDATE ON public.spotlight_campaigns
FOR EACH ROW EXECUTE FUNCTION tryumph_internal.advance_spotlight_revision();

CREATE FUNCTION tryumph_internal.spotlight_title(c public.spotlight_campaigns)
RETURNS text LANGUAGE plpgsql STABLE SET search_path = '' AS $$
DECLARE title text;
BEGIN
  IF c.status <> 'draft' OR NOT c.admin_eligible
     OR NOT public.trainer_is_eligible(c.trainer_id, c.target_type = 'live')
  THEN RETURN NULL; END IF;
  CASE c.target_type
    WHEN 'profile' THEN
      SELECT p.name INTO title FROM public.profiles p
      WHERE p.id = c.target_id AND p.id = c.trainer_id AND p.role = 'trainer';
    WHEN 'program' THEN
      SELECT p.title INTO title FROM public.discoverable_programs p
      WHERE p.id = c.target_id AND p.trainer_id = c.trainer_id;
    WHEN 'live' THEN
      SELECT l.title INTO title FROM public.discoverable_lives l WHERE l.id = c.target_id
        AND l.trainer_id = c.trainer_id AND l.session_type = 'scheduled'
        AND l.status = 'scheduled' AND l.starts_at > now();
    WHEN 'workout' THEN
      SELECT v.title INTO title FROM public.public_workout_catalog v
      WHERE v.id = c.target_id AND v.user_id = c.trainer_id;
    ELSE RETURN NULL;
  END CASE;
  RETURN nullif(btrim(title), '');
END;
$$;

CREATE FUNCTION public.configure_spotlight_placement(
  p_campaign uuid, p_reviewed_at timestamptz, p_start timestamptz, p_end timestamptz,
  p_limit integer, p_enabled boolean
) RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE campaign public.spotlight_campaigns;
BEGIN
  SELECT * INTO campaign FROM public.spotlight_campaigns WHERE id = p_campaign FOR UPDATE;
  IF NOT FOUND OR campaign.updated_at IS DISTINCT FROM p_reviewed_at
    OR (p_enabled AND tryumph_internal.spotlight_title(campaign) IS NULL)
  THEN RAISE EXCEPTION 'Campaign changed or is ineligible'; END IF;
  INSERT INTO public.spotlight_placements (campaign_id, reviewed_at, starts_at, ends_at, impression_limit, enabled)
  VALUES (p_campaign, p_reviewed_at, p_start, p_end, p_limit, p_enabled)
  ON CONFLICT (campaign_id) DO UPDATE SET reviewed_at = EXCLUDED.reviewed_at,
    starts_at = EXCLUDED.starts_at, ends_at = EXCLUDED.ends_at,
    impression_limit = EXCLUDED.impression_limit, enabled = EXCLUDED.enabled;
END;
$$;

CREATE FUNCTION tryumph_internal.spotlight_viewer(p_actor uuid)
RETURNS text LANGUAGE sql STABLE SET search_path = '' AS $$
  SELECT encode(sha256(convert_to(salt || ':spotlight:' || p_actor::text, 'UTF8')), 'hex')
  FROM public.discovery_privacy WHERE singleton;
$$;

CREATE FUNCTION public.issue_spotlight_placement(p_actor uuid)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE viewer text := tryumph_internal.spotlight_viewer(p_actor);
  day date := (clock_timestamp() AT TIME ZONE 'UTC')::date;
  slot public.spotlight_exposures;
  candidate record;
BEGIN
  IF viewer IS NULL OR NOT public.account_can_act(p_actor, false) THEN RETURN NULL; END IF;
  PERFORM pg_advisory_xact_lock(hashtextextended('spotlight:' || viewer, 0));
  SELECT * INTO slot FROM public.spotlight_exposures WHERE viewer_key = viewer AND utc_day = day;
  FOR candidate IN
    SELECT p.campaign_id, p.reviewed_at, c.target_id, c.target_type, t.title, p.ends_at
    FROM public.spotlight_placements p JOIN public.spotlight_campaigns c ON c.id = p.campaign_id
    CROSS JOIN LATERAL (SELECT tryumph_internal.spotlight_title(c) AS title) t
    WHERE p.enabled AND c.updated_at = p.reviewed_at AND c.trainer_id <> p_actor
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

CREATE FUNCTION public.record_spotlight_delivery(p_actor uuid, p_slot uuid, p_event text)
RETURNS boolean LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE slot public.spotlight_exposures;
BEGIN
  IF NOT public.account_can_act(p_actor, false) THEN RETURN false; END IF;
  SELECT * INTO slot FROM public.spotlight_exposures WHERE id = p_slot
    AND viewer_key = tryumph_internal.spotlight_viewer(p_actor)
    AND issued_at + interval '10 minutes' > clock_timestamp()
    AND utc_day = (clock_timestamp() AT TIME ZONE 'UTC')::date FOR UPDATE;
  IF NOT FOUND THEN RETURN false; END IF;
  PERFORM 1 FROM public.spotlight_placements p JOIN public.spotlight_campaigns c ON c.id = p.campaign_id
  WHERE p.campaign_id = slot.campaign_id AND p.reviewed_at = slot.reviewed_at AND p.enabled AND c.updated_at = p.reviewed_at
    AND p.starts_at <= clock_timestamp() AND p.ends_at > clock_timestamp()
    AND public.live_class_chat_visible(p_actor, c.trainer_id)
    AND tryumph_internal.spotlight_title(c) IS NOT NULL FOR UPDATE OF p;
  IF NOT FOUND THEN RETURN false; END IF;
  IF p_event = 'impression' AND slot.issued_at <= clock_timestamp() - interval '1 second' THEN
    IF NOT slot.seen THEN
      UPDATE public.spotlight_exposures SET seen = true WHERE id = slot.id;
      UPDATE public.spotlight_placements SET impressions = impressions + 1 WHERE campaign_id = slot.campaign_id;
    END IF;
  ELSIF p_event = 'click' THEN
    IF NOT slot.opened THEN
      UPDATE public.spotlight_exposures SET opened = true WHERE id = slot.id;
      UPDATE public.spotlight_placements SET clicks = clicks + 1 WHERE campaign_id = slot.campaign_id;
    END IF;
  ELSE RETURN false;
  END IF;
  RETURN true;
END;
$$;

CREATE FUNCTION public.read_spotlight_placement(p_campaign uuid, p_trainer uuid)
RETURNS jsonb LANGUAGE sql STABLE SECURITY DEFINER SET search_path = '' AS $$
  SELECT jsonb_build_object('startsAt', p.starts_at, 'endsAt', p.ends_at,
    'limit', p.impression_limit, 'enabled', p.enabled AND p.reviewed_at = c.updated_at
      AND tryumph_internal.spotlight_title(c) IS NOT NULL,
    'issued', p.issued, 'impressions', p.impressions, 'clicks', p.clicks)
  FROM public.spotlight_placements p JOIN public.spotlight_campaigns c ON c.id = p.campaign_id
  WHERE p.campaign_id = p_campaign AND (p_trainer IS NULL OR c.trainer_id = p_trainer);
$$;

ALTER FUNCTION public.purge_discovery_demand() RENAME TO purge_discovery_demand_v192;
REVOKE ALL ON FUNCTION public.purge_discovery_demand_v192() FROM PUBLIC, anon, authenticated, service_role;
CREATE FUNCTION public.purge_discovery_demand()
RETURNS bigint LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE previous bigint; removed bigint;
BEGIN
  previous := public.purge_discovery_demand_v192();
  DELETE FROM public.spotlight_exposures WHERE utc_day < (now() AT TIME ZONE 'UTC')::date - 1;
  GET DIAGNOSTICS removed = ROW_COUNT;
  RETURN previous + removed;
END;
$$;

REVOKE ALL ON FUNCTION tryumph_internal.advance_spotlight_revision(),
  tryumph_internal.spotlight_title(public.spotlight_campaigns),
  tryumph_internal.spotlight_viewer(uuid), public.purge_discovery_demand(),
  public.configure_spotlight_placement(uuid,timestamptz,timestamptz,timestamptz,integer,boolean),
  public.issue_spotlight_placement(uuid), public.record_spotlight_delivery(uuid,uuid,text),
  public.read_spotlight_placement(uuid,uuid) FROM PUBLIC, anon, authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.purge_discovery_demand(),
  public.configure_spotlight_placement(uuid,timestamptz,timestamptz,timestamptz,integer,boolean),
  public.issue_spotlight_placement(uuid), public.record_spotlight_delivery(uuid,uuid,text),
  public.read_spotlight_placement(uuid,uuid) TO service_role;
COMMIT;
