BEGIN;

-- Each trainer command has a durable key. A retried start cannot reopen a
-- break that already ended or replace a newer active break.
CREATE TABLE public.live_class_water_breaks (
  session_id uuid NOT NULL REFERENCES public.live_sessions(id) ON DELETE CASCADE,
  id uuid NOT NULL,
  started_at timestamptz NOT NULL,
  ends_at timestamptz NOT NULL CHECK (ends_at = started_at + interval '60 seconds'),
  resumed_at timestamptz CHECK (resumed_at >= started_at AND resumed_at < ends_at),
  PRIMARY KEY (session_id, id)
);
CREATE INDEX live_class_water_breaks_active
  ON public.live_class_water_breaks (session_id, ends_at DESC)
  WHERE resumed_at IS NULL;
ALTER TABLE public.live_class_water_breaks ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.live_class_water_breaks FROM PUBLIC, anon, authenticated, service_role;

CREATE FUNCTION public.read_live_water_break(p_actor uuid, p_session uuid)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE
  host boolean := public.live_class_chat_actor(p_actor, p_session);
  snapshot_at timestamptz := clock_timestamp();
  current_break public.live_class_water_breaks%ROWTYPE;
BEGIN
  SELECT * INTO current_break FROM public.live_class_water_breaks
    WHERE session_id = p_session AND resumed_at IS NULL AND ends_at > snapshot_at
    ORDER BY ends_at DESC LIMIT 1;
  RETURN jsonb_build_object(
    'isHost', host,
    'breakId', current_break.id,
    'endsAt', current_break.ends_at,
    'serverTime', snapshot_at
  );
END;
$$;

CREATE FUNCTION public.set_live_water_break(
  p_actor uuid, p_session uuid, p_break uuid, p_action text
) RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE command_at timestamptz;
BEGIN
  IF p_session IS NULL OR p_break IS NULL OR p_action IS NULL OR p_action NOT IN ('start', 'resume') THEN
    RAISE EXCEPTION 'Invalid water break command';
  END IF;

  -- Keep class eligibility stable while updating only the break table.
  PERFORM id FROM public.live_sessions WHERE id = p_session FOR SHARE;
  IF NOT public.live_class_chat_actor(p_actor, p_session) THEN
    RAISE EXCEPTION 'Only the hosting trainer can control a water break';
  END IF;
  IF p_action = 'start' AND NOT public.account_can_act(p_actor, true) THEN
    RAISE EXCEPTION 'Only an eligible hosting trainer can start a water break';
  END IF;

  PERFORM pg_advisory_xact_lock(hashtextextended('live-water-break:' || p_session::text, 0));
  command_at := clock_timestamp();
  IF p_action = 'start' THEN
    -- Persist ignored commands as zero-duration breaks for durable retry safety.
    INSERT INTO public.live_class_water_breaks(session_id, id, started_at, ends_at, resumed_at)
    VALUES (
      p_session, p_break, command_at, command_at + interval '60 seconds',
      CASE WHEN EXISTS (
        SELECT 1 FROM public.live_class_water_breaks
        WHERE session_id = p_session AND resumed_at IS NULL AND ends_at > command_at
      ) THEN command_at END
    )
    ON CONFLICT (session_id, id) DO NOTHING;
  ELSE
    UPDATE public.live_class_water_breaks SET resumed_at = command_at
      WHERE session_id = p_session AND id = p_break AND resumed_at IS NULL AND ends_at > command_at;
  END IF;

  -- The caller sees current state even when its own command was stale.
  RETURN public.read_live_water_break(p_actor, p_session);
END;
$$;

REVOKE ALL ON FUNCTION public.read_live_water_break(uuid, uuid),
  public.set_live_water_break(uuid, uuid, uuid, text) FROM PUBLIC, anon, authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.read_live_water_break(uuid, uuid),
  public.set_live_water_break(uuid, uuid, uuid, text) TO service_role;

COMMIT;
