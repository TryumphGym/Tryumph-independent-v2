BEGIN;

ALTER TABLE public.spotlight_exposures
  ADD COLUMN opened_at timestamptz,
  ADD COLUMN outcome_recorded boolean NOT NULL DEFAULT false;
ALTER TABLE public.spotlight_placements
  ADD COLUMN enrollments integer NOT NULL DEFAULT 0 CHECK (enrollments>=0),
  ADD COLUMN verified_entries integer NOT NULL DEFAULT 0 CHECK (verified_entries>=0);

CREATE FUNCTION tryumph_internal.stamp_spotlight_open()
RETURNS trigger LANGUAGE plpgsql SET search_path='' AS $$
BEGIN
  IF NEW.opened AND NOT OLD.opened THEN NEW.opened_at := clock_timestamp(); END IF;
  RETURN NEW;
END;
$$;
CREATE TRIGGER stamp_spotlight_open BEFORE UPDATE OF opened ON public.spotlight_exposures
FOR EACH ROW EXECUTE FUNCTION tryumph_internal.stamp_spotlight_open();

-- Only authoritative domain writes may record an outcome. No client endpoint,
-- payment mutation, new viewer identifiers or cross-target attribution.
CREATE FUNCTION tryumph_internal.record_spotlight_outcome(p_user uuid,p_target uuid,p_type text)
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
DECLARE slot_id uuid; campaign uuid;
BEGIN
  SELECT e.id,e.campaign_id INTO slot_id,campaign
  FROM public.spotlight_exposures e
  JOIN public.spotlight_placements p ON p.campaign_id=e.campaign_id AND p.reviewed_at=e.reviewed_at
  JOIN public.spotlight_campaigns c ON c.id=e.campaign_id AND c.updated_at=e.reviewed_at
  WHERE e.viewer_key=tryumph_internal.spotlight_viewer(p_user)
    AND e.opened_at>clock_timestamp()-interval '10 minutes' AND NOT e.outcome_recorded
    AND p.enabled AND p.starts_at<=clock_timestamp() AND p.ends_at>clock_timestamp()
    AND c.target_id=p_target AND c.target_type=p_type
    AND public.live_class_chat_visible(p_user,c.trainer_id)
  ORDER BY e.opened_at DESC LIMIT 1 FOR UPDATE OF e;
  IF NOT FOUND THEN RETURN; END IF;
  UPDATE public.spotlight_exposures SET outcome_recorded=true WHERE id=slot_id;
  UPDATE public.spotlight_placements SET
    enrollments=enrollments+CASE WHEN p_type='program' THEN 1 ELSE 0 END,
    verified_entries=verified_entries+CASE WHEN p_type='live' THEN 1 ELSE 0 END
  WHERE campaign_id=campaign;
END;
$$;

CREATE FUNCTION tryumph_internal.spotlight_program_enrollment()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
BEGIN
  IF NEW.state='active' THEN
    PERFORM tryumph_internal.record_spotlight_outcome(NEW.user_id,NEW.program_id,'program');
  END IF;
  RETURN NEW;
END;
$$;
CREATE TRIGGER spotlight_program_enrollment AFTER INSERT ON public.program_enrollments
FOR EACH ROW EXECUTE FUNCTION tryumph_internal.spotlight_program_enrollment();

CREATE FUNCTION tryumph_internal.spotlight_live_entry()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
BEGIN
  IF NEW.first_joined_at IS NOT NULL
     AND (TG_OP='INSERT' OR OLD.first_joined_at IS NULL) THEN
    PERFORM tryumph_internal.record_spotlight_outcome(NEW.user_id,NEW.session_id,'live');
  END IF;
  RETURN NEW;
END;
$$;
CREATE TRIGGER spotlight_live_entry AFTER INSERT OR UPDATE OF first_joined_at ON public.live_room_access
FOR EACH ROW EXECUTE FUNCTION tryumph_internal.spotlight_live_entry();

CREATE OR REPLACE FUNCTION public.read_spotlight_placement(p_campaign uuid,p_trainer uuid)
RETURNS jsonb LANGUAGE sql STABLE SECURITY DEFINER SET search_path='' AS $$
  SELECT jsonb_build_object('startsAt', p.starts_at, 'endsAt', p.ends_at,
    'limit', p.impression_limit, 'enabled', p.enabled AND p.reviewed_at = c.updated_at
      AND tryumph_internal.spotlight_title(c) IS NOT NULL,
    'issued', p.issued, 'impressions', p.impressions, 'clicks', p.clicks,
    'enrollments',p.enrollments,'verifiedEntries',p.verified_entries)
  FROM public.spotlight_placements p JOIN public.spotlight_campaigns c ON c.id=p.campaign_id
  WHERE p.campaign_id=p_campaign AND (p_trainer IS NULL OR c.trainer_id=p_trainer);
$$;
REVOKE ALL ON FUNCTION tryumph_internal.stamp_spotlight_open(),
  tryumph_internal.record_spotlight_outcome(uuid,uuid,text),
  tryumph_internal.spotlight_program_enrollment(),tryumph_internal.spotlight_live_entry()
FROM PUBLIC,anon,authenticated,service_role;
COMMIT;
