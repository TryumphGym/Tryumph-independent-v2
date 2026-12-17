BEGIN;

-- Counts only. No access to personal rows, scheduling binding, or purge operation.
CREATE FUNCTION public.retention_review_preview()
RETURNS jsonb LANGUAGE sql STABLE SECURITY DEFINER SET search_path = '' AS $$
  SELECT jsonb_build_object(
    'asOf', statement_timestamp(),
    'unlinkedRecordingCandidates', (
      SELECT count(*) FROM public.live_recordings
      WHERE trainer_video_id IS NULL AND object_key IS NOT NULL
        AND status = 'completed'
        AND (import_lease_until IS NULL OR import_lease_until <= statement_timestamp())
        AND updated_at <= statement_timestamp() - interval '30 days'
    ),
    'olderDiscoveryObservations', (
      SELECT count(*) FROM public.public_discovery_observations
      WHERE day < (statement_timestamp() AT TIME ZONE 'UTC')::date - 90
    ),
    'deletionCasesAtTarget', (
      SELECT count(*) FROM public.account_deletion_cases
      WHERE review_state IN ('received', 'reviewing')
        AND requested_at <= statement_timestamp() - interval '30 days'
    ),
    'deletionCasesOnHold', (
      SELECT count(*) FROM public.account_deletion_cases WHERE review_state = 'on_hold'
    )
  )
$$;

REVOKE ALL ON FUNCTION public.retention_review_preview() FROM PUBLIC, anon, authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.retention_review_preview() TO service_role;

COMMIT;
