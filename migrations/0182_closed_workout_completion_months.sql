BEGIN;

-- Fixed, non-overlapping periods prevent the report from exposing changes at
-- individual consent timestamps. Current consent still governs inclusion.
DROP FUNCTION public.creator_workout_completion_metric(uuid, timestamptz, timestamptz);

CREATE INDEX workout_completion_metric_video_date
  ON public.workout_completion_metric_consent (video_id, opted_in_at);

CREATE FUNCTION public.creator_workout_completion_metric(p_owner uuid, p_month date)
RETURNS jsonb
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = '' AS $$
DECLARE
  starts_at timestamptz;
  ends_at timestamptz;
BEGIN
  IF p_owner IS NULL
     OR p_owner IS DISTINCT FROM auth.uid()
     OR NOT public.trainer_is_eligible(p_owner, false)
  THEN
    RAISE EXCEPTION 'Trainer account required' USING ERRCODE = '42501';
  END IF;

  IF p_month IS NULL OR NOT isfinite(p_month)
     OR extract(day FROM p_month) <> 1
     OR p_month >= date_trunc('month', now() AT TIME ZONE 'UTC')::date
  THEN
    RAISE EXCEPTION 'Choose a closed UTC calendar month' USING ERRCODE = '22023';
  END IF;
  starts_at := p_month::timestamp AT TIME ZONE 'UTC';
  ends_at := (p_month::timestamp + interval '1 month') AT TIME ZONE 'UTC';

  RETURN (
    SELECT jsonb_build_object(
      'completions', CASE WHEN count(DISTINCT consent.user_id) >= 10 THEN count(*) / 10 * 10 END
    )
    FROM public.workout_completion_metric_consent consent
    JOIN public.member_workout_playback_progress progress
      ON progress.user_id = consent.user_id AND progress.video_id = consent.video_id
     AND progress.completed
    JOIN public.trainer_videos video
      ON video.id = consent.video_id AND video.user_id = p_owner
     AND video.access_scope = 'public' AND video.review_status = 'approved'
    WHERE consent.opted_in_at >= starts_at AND consent.opted_in_at < ends_at
      AND public.account_can_act(consent.user_id, false)
  );
END;
$$;

REVOKE ALL ON FUNCTION public.creator_workout_completion_metric(uuid, date)
  FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.creator_workout_completion_metric(uuid, date) TO authenticated;

COMMIT;
