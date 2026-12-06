BEGIN;

CREATE FUNCTION public.creator_business_metrics_with_viewers(
  p_start timestamptz, p_end timestamptz
) RETURNS jsonb
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = '' AS $$
DECLARE
  report jsonb;
  viewer_count bigint;
  checkpoint_viewers bigint;
  watched_percentage integer;
BEGIN
  -- The existing report validates trainer identity, account status and dates.
  report := public.creator_business_metrics(p_start, p_end);
  SELECT count(DISTINCT user_id) INTO viewer_count
  FROM public.creator_playbacks
  WHERE trainer_id = auth.uid() AND created_at >= p_start AND created_at < p_end;

  SELECT count(DISTINCT p.user_id),
    floor(avg(least(p.reported_seconds::numeric / (v.minutes * 60), 1)) * 20) * 5
  INTO checkpoint_viewers, watched_percentage
  FROM public.creator_playbacks p
  JOIN public.trainer_videos v ON v.id = p.video_id AND v.user_id = p.trainer_id
  WHERE p.trainer_id = auth.uid() AND p.created_at >= p_start AND p.created_at < p_end
    AND p.reported_seconds > 0 AND v.minutes > 0;

  -- Keep small cohorts private and avoid exposing precise person-level changes.
  RETURN report || jsonb_build_object(
    'uniqueSignedInViewers', CASE WHEN viewer_count >= 10 THEN viewer_count / 10 * 10 END,
    'sampledWatchPercent', CASE WHEN checkpoint_viewers >= 10 THEN watched_percentage END
  );
END;
$$;

REVOKE ALL ON FUNCTION public.creator_business_metrics_with_viewers(timestamptz,timestamptz)
  FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.creator_business_metrics_with_viewers(timestamptz,timestamptz)
  TO authenticated;

COMMIT;
