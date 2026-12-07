BEGIN;

ALTER FUNCTION public.creator_business_metrics_with_viewers(timestamptz, timestamptz)
  RENAME TO creator_business_metrics_with_viewers_v118;
REVOKE ALL ON FUNCTION public.creator_business_metrics_with_viewers_v118(timestamptz, timestamptz)
  FROM PUBLIC, anon, authenticated;

CREATE FUNCTION public.creator_business_metrics_with_viewers(
  p_start timestamptz, p_end timestamptz
) RETURNS jsonb
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = '' AS $$
DECLARE
  trainer uuid := auth.uid();
  report jsonb;
  engagement jsonb;
BEGIN
  -- Existing report checks trainer authorization and the requested period.
  report := public.creator_business_metrics_with_viewers_v118(p_start, p_end);

  WITH visible_posts AS (
    SELECT id FROM public.posts
    WHERE trybe = 'coach-' || trainer::text AND NOT is_hidden
      AND (audience <> 'subscribers' OR author_id = trainer)
      AND public.post_photos_ready(id)
  ), interactions AS (
    SELECT 'comment' AS kind, comment.author_id AS member_id
    FROM visible_posts AS post
    JOIN public.post_comments AS comment ON comment.post_id = post.id
    WHERE comment.created_at >= p_start AND comment.created_at < p_end
      AND comment.author_id <> trainer AND NOT comment.is_hidden
      AND NOT EXISTS (
        SELECT 1 FROM public.creator_comment_holds AS hold
        WHERE hold.comment_id = comment.id AND hold.hidden
      )
    UNION ALL
    SELECT 'ballot', ballot.user_id
    FROM visible_posts AS post
    JOIN public.trybe_poll_ballots AS ballot ON ballot.poll_id = post.id
    WHERE ballot.updated_at >= p_start AND ballot.updated_at < p_end
      AND ballot.user_id <> trainer
  ), totals AS (
    SELECT count(DISTINCT member_id) AS participants,
      count(*) FILTER (WHERE kind = 'comment') AS comments,
      count(DISTINCT member_id) FILTER (WHERE kind = 'comment') AS commenters,
      count(*) FILTER (WHERE kind = 'ballot') AS ballots,
      count(DISTINCT member_id) FILTER (WHERE kind = 'ballot') AS voters
    FROM interactions
  )
  SELECT jsonb_build_object(
    'trybeParticipants', CASE WHEN participants >= 10 THEN participants / 10 * 10 END,
    'trybeComments', CASE WHEN commenters >= 10 THEN comments / 10 * 10 END,
    'trybePollBallots', CASE WHEN voters >= 10 THEN ballots / 10 * 10 END
  ) INTO engagement FROM totals;

  RETURN report || engagement;
END;
$$;

REVOKE ALL ON FUNCTION public.creator_business_metrics_with_viewers(timestamptz, timestamptz)
  FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.creator_business_metrics_with_viewers(timestamptz, timestamptz)
  TO authenticated;

COMMIT;
