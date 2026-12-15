BEGIN;

-- Signing can involve Storage I/O. Recheck the exact authorized media and
-- entitlement before returning any link that was generated from an earlier read.
CREATE FUNCTION public.start_bound_program_usage(
  p_user uuid, p_edition uuid, p_step uuid, p_expected jsonb,
  p_grant_expires timestamptz, p_variation uuid DEFAULT NULL
)
RETURNS uuid LANGUAGE plpgsql SECURITY DEFINER SET search_path = ''
AS $$
DECLARE result uuid;
BEGIN
  IF p_grant_expires IS NULL OR NOT isfinite(p_grant_expires)
    OR p_grant_expires <= clock_timestamp()
  THEN RAISE EXCEPTION 'Program access expired'; END IF;

  INSERT INTO public.program_usage(user_id, edition_id, step_id, video_id)
  SELECT p_user, p_edition, p_step, media.id
  FROM public.program_media_access(p_user, p_edition, p_step, p_variation) AS media
  JOIN public.trainer_videos video ON video.id = media.id
  WHERE (media.access_expires_at IS NULL OR p_grant_expires <= media.access_expires_at)
    AND p_expected = jsonb_build_object(
      'video', media.id, 'path', media.path, 'scope', media.access_scope,
      'ads', coalesce(media.ads_allowed, false), 'image', media.image_path,
      'registration', video.registration_required, 'category', video.category
    )
  RETURNING id INTO result;
  IF NOT FOUND THEN RAISE EXCEPTION 'Program media or entitlement changed'; END IF;
  RETURN result;
END;
$$;

REVOKE ALL ON FUNCTION public.start_bound_program_usage(uuid,uuid,uuid,jsonb,timestamptz,uuid)
  FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.start_bound_program_usage(uuid,uuid,uuid,jsonb,timestamptz,uuid)
  TO service_role;
COMMIT;
