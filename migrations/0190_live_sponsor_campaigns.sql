BEGIN;

-- The placement configuration reuses the reviewed direct sponsor creative.
-- It is separate from the existing on-demand campaign switch and delivery.
CREATE TABLE public.live_sponsor_campaigns (
  campaign_id uuid PRIMARY KEY REFERENCES public.water_break_campaigns(id) ON DELETE CASCADE,
  enabled boolean NOT NULL DEFAULT false,
  creative_approved boolean NOT NULL DEFAULT false,
  sponsor_eligible boolean NOT NULL DEFAULT false,
  video_seconds integer CHECK (video_seconds BETWEEN 1 AND 15),
  starts_at timestamptz NOT NULL,
  ends_at timestamptz NOT NULL,
  scope text NOT NULL,
  class_id uuid REFERENCES public.live_sessions(id) ON DELETE CASCADE,
  trainer_id uuid REFERENCES public.profiles(id) ON DELETE CASCADE,
  category text,
  max_impressions integer NOT NULL CHECK (max_impressions BETWEEN 1 AND 1000000),
  viewer_daily_cap integer NOT NULL CHECK (viewer_daily_cap BETWEEN 1 AND 10),
  CHECK (isfinite(starts_at) AND isfinite(ends_at) AND starts_at < ends_at),
  CHECK (NOT enabled OR (creative_approved AND sponsor_eligible)),
  CHECK (
    (scope = 'platform' AND class_id IS NULL AND trainer_id IS NULL AND category IS NULL)
    OR (scope = 'class' AND class_id IS NOT NULL AND trainer_id IS NULL AND category IS NULL)
    OR (scope = 'trainer' AND class_id IS NULL AND trainer_id IS NOT NULL AND category IS NULL)
    OR (scope = 'category' AND class_id IS NULL AND trainer_id IS NULL
      AND category IS NOT NULL AND char_length(category) BETWEEN 1 AND 60
      AND category = btrim(category) AND category !~* 'youth|homeschool|nutrition')
  )
);
CREATE INDEX live_sponsor_campaign_schedule
  ON public.live_sponsor_campaigns (starts_at, ends_at) WHERE enabled;
ALTER TABLE public.live_sponsor_campaigns ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.live_sponsor_campaigns FROM PUBLIC, anon, authenticated, service_role;
GRANT SELECT ON public.live_sponsor_campaigns TO service_role;

CREATE TABLE public.trainer_live_sponsor_preferences (
  trainer_id uuid PRIMARY KEY REFERENCES public.profiles(id) ON DELETE CASCADE,
  opted_out boolean NOT NULL DEFAULT true
);
ALTER TABLE public.trainer_live_sponsor_preferences ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.trainer_live_sponsor_preferences FROM PUBLIC, anon, authenticated, service_role;
GRANT SELECT ON public.trainer_live_sponsor_preferences TO service_role;

CREATE FUNCTION public.get_my_live_sponsor_opt_out()
RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path = '' AS $$
  SELECT coalesce((SELECT p.opted_out FROM public.trainer_live_sponsor_preferences p
    JOIN public.profiles profile ON profile.id = p.trainer_id AND profile.role = 'trainer'
    WHERE p.trainer_id = auth.uid() AND public.account_can_act(auth.uid(),false)), true);
$$;

CREATE FUNCTION public.set_my_live_sponsor_opt_out(p_owner uuid, p_opted_out boolean)
RETURNS boolean LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE viewer uuid := auth.uid();
BEGIN
  IF viewer IS NULL OR viewer IS DISTINCT FROM p_owner OR p_opted_out IS NULL OR NOT public.account_can_act(viewer,false)
    OR NOT EXISTS (SELECT 1 FROM public.profiles WHERE id = viewer AND role = 'trainer')
  THEN RAISE EXCEPTION 'Trainer sponsorship preference unavailable' USING ERRCODE = '42501'; END IF;
  INSERT INTO public.trainer_live_sponsor_preferences (trainer_id,opted_out)
  VALUES (viewer,p_opted_out)
  ON CONFLICT (trainer_id) DO UPDATE SET opted_out = EXCLUDED.opted_out;
  RETURN p_opted_out;
END;
$$;

-- The server checks founder identity before calling this service-only function.
-- Concurrent base creative edits and founder approval take the same row lock.
CREATE FUNCTION public.save_live_sponsor_campaign(p_campaign uuid, p_creative jsonb, p_config jsonb)
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE
  base public.water_break_campaigns%ROWTYPE;
  config public.live_sponsor_campaigns%ROWTYPE;
BEGIN
  SELECT * INTO base FROM public.water_break_campaigns WHERE id = p_campaign FOR UPDATE;
  IF NOT FOUND OR p_creative IS DISTINCT FROM jsonb_build_object(
    'title',base.title,'creativeUrl',base.creative_url,'destinationUrl',base.destination_url,'creativeType',base.creative_type
  ) THEN RAISE EXCEPTION 'The sponsor creative changed. Reload and review it again.'; END IF;
  config := jsonb_populate_record(NULL::public.live_sponsor_campaigns,p_config);
  IF ((base.creative_type = 'video') IS DISTINCT FROM (config.video_seconds IS NOT NULL))
    OR (config.trainer_id IS NOT NULL AND NOT EXISTS (
      SELECT 1 FROM public.profiles WHERE id = config.trainer_id AND role = 'trainer'
    ))
    OR (config.class_id IS NOT NULL AND NOT EXISTS (
      SELECT 1 FROM public.live_sessions WHERE id = config.class_id AND session_type = 'scheduled'
        AND category !~* 'youth|homeschool|nutrition'
    ))
  THEN RAISE EXCEPTION 'Invalid sponsorship creative or target'; END IF;

  INSERT INTO public.live_sponsor_campaigns (
    campaign_id,enabled,creative_approved,sponsor_eligible,video_seconds,starts_at,ends_at,
    scope,class_id,trainer_id,category,max_impressions,viewer_daily_cap
  ) VALUES (
    p_campaign,config.enabled,config.creative_approved,config.sponsor_eligible,config.video_seconds,
    config.starts_at,config.ends_at,config.scope,config.class_id,config.trainer_id,config.category,
    config.max_impressions,config.viewer_daily_cap
  ) ON CONFLICT (campaign_id) DO UPDATE SET
    enabled = EXCLUDED.enabled, creative_approved = EXCLUDED.creative_approved,
    sponsor_eligible = EXCLUDED.sponsor_eligible, video_seconds = EXCLUDED.video_seconds,
    starts_at = EXCLUDED.starts_at, ends_at = EXCLUDED.ends_at, scope = EXCLUDED.scope,
    class_id = EXCLUDED.class_id, trainer_id = EXCLUDED.trainer_id, category = EXCLUDED.category,
    max_impressions = EXCLUDED.max_impressions, viewer_daily_cap = EXCLUDED.viewer_daily_cap;
END;
$$;

CREATE FUNCTION tryumph_internal.invalidate_live_sponsor_creative()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
BEGIN
  IF (NEW.title,NEW.creative_url,NEW.destination_url,NEW.creative_type)
    IS DISTINCT FROM (OLD.title,OLD.creative_url,OLD.destination_url,OLD.creative_type)
  THEN
    UPDATE public.live_sponsor_campaigns SET enabled = false, creative_approved = false, sponsor_eligible = false
      WHERE campaign_id = NEW.id;
  END IF;
  RETURN NEW;
END;
$$;

CREATE TRIGGER invalidate_live_sponsor_creative
  AFTER UPDATE OF title,creative_url,destination_url,creative_type ON public.water_break_campaigns
  FOR EACH ROW EXECUTE FUNCTION tryumph_internal.invalidate_live_sponsor_creative();

REVOKE ALL ON FUNCTION public.get_my_live_sponsor_opt_out(), public.set_my_live_sponsor_opt_out(uuid,boolean),
  public.save_live_sponsor_campaign(uuid,jsonb,jsonb), tryumph_internal.invalidate_live_sponsor_creative()
  FROM PUBLIC, anon, authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.get_my_live_sponsor_opt_out(), public.set_my_live_sponsor_opt_out(uuid,boolean) TO authenticated;
GRANT EXECUTE ON FUNCTION public.save_live_sponsor_campaign(uuid,jsonb,jsonb) TO service_role;

COMMIT;
