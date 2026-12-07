BEGIN;

CREATE OR REPLACE FUNCTION public.creator_session_summary(p_start timestamptz, p_end timestamptz)
RETURNS jsonb
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = '' AS $$
DECLARE
  trainer uuid := auth.uid();
BEGIN
  IF trainer IS NULL OR NOT public.account_can_act(trainer, false)
    OR NOT EXISTS (SELECT 1 FROM public.profiles WHERE id = trainer AND role = 'trainer')
    OR p_start IS NULL OR p_end IS NULL
    OR NOT pg_catalog.isfinite(p_start) OR NOT pg_catalog.isfinite(p_end)
    OR p_start >= p_end OR p_end - p_start > interval '366 days'
  THEN
    RAISE EXCEPTION 'Trainer and valid reporting dates required' USING ERRCODE = '22023';
  END IF;

  RETURN (
    WITH classes AS (
      SELECT id, status
      FROM public.live_sessions
      WHERE trainer_id = trainer AND starts_at >= p_start AND starts_at < p_end
    ), live_records AS (
      SELECT access.session_id, access.user_id,
        access.status IN ('pending', 'paid') AND classes.status <> 'cancelled' AS registered,
        access.first_joined_at IS NOT NULL AS attended
      FROM classes JOIN public.live_room_access access ON access.session_id = classes.id
      WHERE access.user_id <> trainer
      UNION ALL
      SELECT access.session_id, access.user_id,
        access.paid_rebooked_at IS NULL AND classes.status <> 'cancelled',
        access.attended_at IS NOT NULL
      FROM classes JOIN public.subscriber_live_access access ON access.session_id = classes.id
      WHERE access.user_id <> trainer
    ), member_sessions AS (
      SELECT session_id, user_id, bool_or(registered) AS registered, bool_or(attended) AS attended
      FROM live_records
      GROUP BY session_id, user_id
    ), repeat_attendance AS (
      SELECT count(*) AS repeat_members
      FROM (
        SELECT user_id FROM member_sessions WHERE attended GROUP BY user_id HAVING count(*) >= 2
      ) repeats
    ), private_bookings AS (
      SELECT status, delivered_at, member_id, starts_at
      FROM public.private_session_access
      WHERE trainer_id = trainer AND starts_at >= p_start AND starts_at < p_end
    ), repeat_clients AS (
      SELECT count(*) AS clients FROM (
        SELECT member_id FROM private_bookings WHERE delivered_at IS NOT NULL
        AND member_id <> trainer GROUP BY member_id HAVING count(DISTINCT starts_at) >= 2
      ) repeated
    )
    SELECT jsonb_build_object(
      'liveRegistrations', (SELECT count(*) FROM member_sessions WHERE registered),
      'liveAttendances', (SELECT count(*) FROM member_sessions WHERE attended),
      'liveClassesCancelled', (SELECT count(*) FROM classes WHERE status = 'cancelled'),
      'repeatLiveAttendees', (SELECT CASE WHEN repeat_members >= 10 THEN repeat_members / 10 * 10 END FROM repeat_attendance),
      'repeatPrivateClients', (SELECT CASE WHEN clients >= 10 THEN clients / 10 * 10 END FROM repeat_clients),
      'privateBooked', (SELECT count(*) FROM private_bookings WHERE status IN ('paid', 'deposit_paid', 'balance_pending', 'credential_hold')),
      'privateDelivered', (SELECT count(*) FROM private_bookings WHERE delivered_at IS NOT NULL),
      'privateCancelled', (SELECT count(*) FROM private_bookings WHERE status = 'cancelled'),
      'privateRefunded', (SELECT count(*) FROM private_bookings WHERE status = 'refunded')
    )
  );
END;
$$;

REVOKE ALL ON FUNCTION public.creator_session_summary(timestamptz, timestamptz)
  FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.creator_session_summary(timestamptz, timestamptz)
  TO authenticated;

COMMIT;
