BEGIN;

CREATE TABLE public.push_reminder_deliveries (
  reminder_id uuid NOT NULL REFERENCES public.push_reminders(id) ON DELETE CASCADE,
  endpoint text NOT NULL REFERENCES public.push_subscriptions(endpoint) ON DELETE CASCADE,
  attempts integer NOT NULL DEFAULT 0,
  next_attempt_at timestamptz NOT NULL DEFAULT now(),
  lease_token uuid,
  lease_expires_at timestamptz,
  outcome text CHECK (outcome IN ('delivered', 'skipped')),
  PRIMARY KEY (reminder_id, endpoint),
  CHECK ((lease_token IS NULL) = (lease_expires_at IS NULL))
);
CREATE INDEX push_deliveries_pending ON public.push_reminder_deliveries (next_attempt_at)
  WHERE outcome IS NULL;
CREATE INDEX push_deliveries_endpoint ON public.push_reminder_deliveries (endpoint);
ALTER TABLE public.push_reminder_deliveries ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.push_reminder_deliveries FROM PUBLIC, anon, authenticated, service_role;

CREATE FUNCTION public.live_push_reminder_cutoff(p_user uuid, p_live text, p_fire timestamptz)
RETURNS timestamptz LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public, pg_temp AS $$
  SELECT l.starts_at
  FROM live_sessions l JOIN live_room_access access ON access.session_id = l.id
  WHERE l.id = CASE WHEN p_live ~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$'
      THEN p_live::uuid END
    AND l.status = 'scheduled'
    AND p_fire = date_trunc('milliseconds', l.starts_at) - interval '10 minutes'
    AND access.user_id = p_user AND access.status IN ('pending', 'paid')
    AND account_can_act(p_user, false)
    AND NOT EXISTS (SELECT 1 FROM notification_preferences p
      WHERE p.user_id = p_user AND NOT p.session_updates)
$$;

CREATE FUNCTION public.claim_due_live_push_deliveries(p_limit integer DEFAULT 24)
RETURNS TABLE(reminder_id uuid, endpoint text, p256dh text, auth_key text, fire_at timestamptz,
  cutoff timestamptz, body text, lease_token uuid, quiet_start integer, quiet_end integer, quiet_timezone text)
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_temp AS $$
DECLARE observed timestamptz := clock_timestamp();
        reminder push_reminders%ROWTYPE;
        deadline timestamptz;
BEGIN
  IF p_limit IS NULL OR p_limit NOT BETWEEN 1 AND 48 THEN RAISE EXCEPTION 'Invalid reminder claim limit'; END IF;

  FOR reminder IN SELECT r.* FROM push_reminders r
    WHERE NOT r.sent AND r.fire_at <= observed
    ORDER BY r.fire_at DESC, r.id LIMIT 250 FOR UPDATE SKIP LOCKED
  LOOP
    deadline := live_push_reminder_cutoff(reminder.user_id, reminder.live_id, reminder.fire_at);
    IF deadline IS NULL OR deadline <= observed THEN
      UPDATE push_reminders SET sent = true WHERE id = reminder.id;
      CONTINUE;
    END IF;
    INSERT INTO push_reminder_deliveries (reminder_id, endpoint)
      SELECT reminder.id, s.endpoint FROM push_subscriptions s WHERE s.user_id = reminder.user_id
    ON CONFLICT DO NOTHING;
    IF NOT EXISTS (SELECT 1 FROM push_reminder_deliveries d
      WHERE d.reminder_id = reminder.id AND d.outcome IS NULL)
    THEN UPDATE push_reminders SET sent = true WHERE id = reminder.id; END IF;
  END LOOP;

  RETURN QUERY
  WITH available AS (
    SELECT d.reminder_id, d.endpoint
    FROM push_reminder_deliveries d
    JOIN push_reminders r ON r.id = d.reminder_id
    JOIN push_subscriptions s ON s.endpoint = d.endpoint AND s.user_id = r.user_id
    WHERE NOT r.sent AND r.fire_at <= observed AND d.outcome IS NULL AND d.attempts < 5
      AND d.next_attempt_at <= observed AND (d.lease_expires_at IS NULL OR d.lease_expires_at <= observed)
      AND live_push_reminder_cutoff(r.user_id, r.live_id, r.fire_at) > observed
    ORDER BY r.fire_at, d.reminder_id, d.endpoint LIMIT p_limit FOR UPDATE OF d SKIP LOCKED
  ), leased AS (
    UPDATE push_reminder_deliveries d SET lease_token = gen_random_uuid(),
      lease_expires_at = observed + interval '90 seconds', attempts = d.attempts + 1
    FROM available a WHERE d.reminder_id = a.reminder_id AND d.endpoint = a.endpoint
    RETURNING d.reminder_id, d.endpoint, d.lease_token
  )
  SELECT r.id, s.endpoint, s.p256dh, s.auth, r.fire_at,
    live_push_reminder_cutoff(r.user_id, r.live_id, r.fire_at),
    l.title || ' starts soon.', d.lease_token, p.quiet_start::integer, p.quiet_end::integer, p.quiet_timezone
  FROM leased d JOIN push_reminders r ON r.id = d.reminder_id
  JOIN push_subscriptions s ON s.endpoint = d.endpoint AND s.user_id = r.user_id
  JOIN live_sessions l ON l.id = CASE WHEN r.live_id ~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$'
    THEN r.live_id::uuid END
  LEFT JOIN notification_preferences p ON p.user_id = r.user_id;
END
$$;

CREATE FUNCTION public.finish_live_push_delivery(
  p_reminder uuid, p_endpoint text, p_lease uuid, p_outcome text,
  p_retry_at timestamptz DEFAULT NULL, p_key text DEFAULT NULL, p_auth text DEFAULT NULL
) RETURNS boolean LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_temp AS $$
DECLARE reminder push_reminders%ROWTYPE;
        delivery push_reminder_deliveries%ROWTYPE;
        deadline timestamptz;
        next_attempt timestamptz;
BEGIN
  IF p_outcome IS NULL OR p_outcome NOT IN ('delivered', 'skipped', 'gone', 'retry')
  THEN RAISE EXCEPTION 'Invalid reminder result'; END IF;
  SELECT * INTO reminder FROM push_reminders WHERE id = p_reminder FOR UPDATE;
  IF NOT FOUND THEN RETURN false; END IF;
  SELECT * INTO delivery FROM push_reminder_deliveries WHERE reminder_id = p_reminder
    AND endpoint = p_endpoint AND lease_token = p_lease AND outcome IS NULL FOR UPDATE;
  IF NOT FOUND THEN RETURN false; END IF;

  deadline := live_push_reminder_cutoff(reminder.user_id, reminder.live_id, reminder.fire_at);
  next_attempt := greatest(clock_timestamp() + interval '15 seconds',
    coalesce(p_retry_at, clock_timestamp() + interval '1 minute'));
  IF p_outcome = 'retry' AND NOT reminder.sent AND delivery.attempts < 5 AND next_attempt < deadline THEN
    UPDATE push_reminder_deliveries SET lease_token = NULL, lease_expires_at = NULL, next_attempt_at = next_attempt
      WHERE reminder_id = p_reminder AND endpoint = p_endpoint;
    RETURN true;
  END IF;

  UPDATE push_reminder_deliveries SET lease_token = NULL, lease_expires_at = NULL,
    outcome = CASE WHEN p_outcome = 'delivered' THEN 'delivered' ELSE 'skipped' END
    WHERE reminder_id = p_reminder AND endpoint = p_endpoint;
  IF p_outcome = 'gone' THEN
    DELETE FROM push_subscriptions WHERE endpoint = p_endpoint AND user_id = reminder.user_id
      AND p256dh = p_key AND auth = p_auth;
  END IF;
  IF NOT EXISTS (SELECT 1 FROM push_reminder_deliveries
    WHERE reminder_id = p_reminder AND outcome IS NULL)
  THEN UPDATE push_reminders SET sent = true WHERE id = p_reminder; END IF;
  RETURN true;
END
$$;

REVOKE ALL ON FUNCTION public.live_push_reminder_cutoff(uuid, text, timestamptz),
  public.claim_due_live_push_deliveries(integer),
  public.finish_live_push_delivery(uuid, text, uuid, text, timestamptz, text, text)
  FROM PUBLIC, anon, authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.claim_due_live_push_deliveries(integer),
  public.finish_live_push_delivery(uuid, text, uuid, text, timestamptz, text, text)
  TO service_role;

INSERT INTO public.launch_schema_versions(version) VALUES ('0111_live_push_reminder_deliveries');
COMMIT;
