BEGIN;
CREATE FUNCTION public.my_creator_content_schedule(p_owner uuid,p_from timestamptz,p_until timestamptz)
RETURNS TABLE(kind text,item_id uuid,title text,scheduled_for timestamptz,state text)
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path='' AS $$
BEGIN
  IF p_owner IS NULL OR auth.uid() IS DISTINCT FROM p_owner OR NOT public.account_can_act(p_owner,false)
    OR NOT EXISTS(SELECT 1 FROM public.profiles WHERE id=p_owner AND role='trainer')
  THEN RAISE EXCEPTION 'Trainer account required' USING ERRCODE='42501'; END IF;
  IF p_from IS NULL OR p_until IS NULL OR NOT isfinite(p_from) OR NOT isfinite(p_until)
    OR p_from>=p_until OR p_until-p_from>interval '93 days'
  THEN RAISE EXCEPTION 'Select a bounded schedule window'; END IF;
  RETURN QUERY
  SELECT * FROM (
    SELECT 'live'::text AS kind,l.id,l.title,l.starts_at,l.status AS state
    FROM public.live_sessions l WHERE l.trainer_id=p_owner AND l.status IN ('scheduled','live','cancelled')
    UNION ALL
    SELECT 'workout_release',v.id,v.title,a.public_at,v.review_status
    FROM public.creator_video_access a JOIN public.trainer_videos v ON v.id=a.video_id AND v.user_id=a.trainer_id
    WHERE a.trainer_id=p_owner AND a.audience='early' AND a.public_at IS NOT NULL
    UNION ALL
    SELECT 'trybe_post',c.id,left(c.body,120),c.scheduled_at,'scheduled'
    FROM public.creator_trybe_publications c WHERE c.author_id=p_owner AND c.published_at IS NULL AND c.scheduled_at IS NOT NULL
  ) entries WHERE entries.starts_at>=p_from AND entries.starts_at<p_until
  ORDER BY entries.starts_at,entries.kind,entries.id LIMIT 501;
END;
$$;
REVOKE ALL ON FUNCTION public.my_creator_content_schedule(uuid,timestamptz,timestamptz) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.my_creator_content_schedule(uuid,timestamptz,timestamptz) TO authenticated;
COMMIT;
