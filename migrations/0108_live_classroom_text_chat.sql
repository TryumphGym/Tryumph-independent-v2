BEGIN;

CREATE TABLE public.live_class_chat_state (
  session_id uuid PRIMARY KEY REFERENCES public.live_sessions(id) ON DELETE CASCADE,
  paused boolean NOT NULL DEFAULT false
);
CREATE TABLE public.live_class_chat_messages (
  id uuid PRIMARY KEY,
  session_id uuid NOT NULL REFERENCES public.live_sessions(id) ON DELETE CASCADE,
  sender_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  body text NOT NULL CHECK (length(body) BETWEEN 1 AND 300 AND body !~ '[[:cntrl:]]'),
  sent_at timestamptz NOT NULL DEFAULT now(),
  hidden_at timestamptz
);
CREATE INDEX live_class_chat_recent ON public.live_class_chat_messages (session_id, sent_at DESC, id DESC);
CREATE INDEX live_class_chat_sender_rate ON public.live_class_chat_messages (sender_id, sent_at DESC);
CREATE INDEX live_class_chat_retention ON public.live_class_chat_messages (sent_at);
ALTER TABLE public.live_class_chat_state ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.live_class_chat_messages ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.live_class_chat_state, public.live_class_chat_messages
FROM PUBLIC, anon, authenticated, service_role;

-- Read-only admission check. Chat never obtains a reservation, consumes a token
-- or allowance, modifies a provider permission, or participates in recording.
CREATE FUNCTION public.live_class_chat_actor(p_actor uuid, p_session uuid)
RETURNS boolean LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = public, pg_temp AS $$
DECLARE class live_sessions%ROWTYPE;
BEGIN
  SELECT * INTO class FROM live_sessions WHERE id = p_session;
  IF NOT FOUND OR p_actor IS NULL OR class.status <> 'live'
    OR now() < class.starts_at - interval '10 minutes'
    OR now() >= class.starts_at + (class.minutes + 15) * interval '1 minute'
    OR NOT account_can_act(p_actor, false) OR NOT trainer_is_eligible(class.trainer_id, true)
    OR NOT (
      class.trainer_id = p_actor OR EXISTS (
        SELECT 1 FROM live_room_access a WHERE a.session_id = p_session
          AND a.user_id = p_actor AND a.status = 'paid' AND a.first_joined_at IS NOT NULL
      ) OR (
        EXISTS (SELECT 1 FROM subscriber_live_access a WHERE a.session_id = p_session
          AND a.user_id = p_actor AND a.attended_at IS NOT NULL AND a.paid_rebooked_at IS NULL)
        AND coalesce(live_subscription_deadline(p_actor, p_session) > now(), false)
      )
    )
  THEN RAISE EXCEPTION 'Verified classroom attendance required'; END IF;
  RETURN class.trainer_id = p_actor;
END
$$;

CREATE FUNCTION public.live_class_chat_visible(p_viewer uuid, p_sender uuid)
RETURNS boolean LANGUAGE sql STABLE SET search_path = public, pg_temp AS $$
  SELECT NOT EXISTS (
    SELECT 1 FROM message_controls c WHERE c.blocked AND
    ((c.user_id = p_viewer AND c.other_id = p_sender) OR
     (c.user_id = p_sender AND c.other_id = p_viewer))
  )
$$;

CREATE FUNCTION public.read_live_class_chat(p_actor uuid, p_session uuid)
RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = public, pg_temp AS $$
DECLARE host boolean := live_class_chat_actor(p_actor, p_session);
BEGIN
  RETURN jsonb_build_object(
    'isHost', host,
    'paused', coalesce((SELECT paused FROM live_class_chat_state WHERE session_id=p_session), false),
    'canSend', account_can_act(p_actor, true),
    'messages', (
      SELECT coalesce(jsonb_agg(jsonb_build_object(
        'id', visible.id, 'name', visible.name, 'text', visible.body,
        'sentAt', visible.sent_at, 'mine', visible.sender_id = p_actor
      ) ORDER BY visible.sent_at, visible.id), '[]'::jsonb)
      FROM (
        SELECT m.id, m.body, m.sent_at, m.sender_id, left(coalesce(p.name, 'Member'), 80) AS name
        FROM live_class_chat_messages m LEFT JOIN profiles p ON p.id = m.sender_id
        WHERE m.session_id = p_session AND m.hidden_at IS NULL
          AND m.sent_at > now() - interval '24 hours'
          AND live_class_chat_visible(p_actor, m.sender_id)
        ORDER BY m.sent_at DESC, m.id DESC
        LIMIT 80
      ) visible
    )
  );
END
$$;

CREATE FUNCTION public.send_live_class_chat(p_actor uuid, p_session uuid, p_id uuid, p_text text)
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_temp AS $$
DECLARE paused_now boolean; previous live_class_chat_messages%ROWTYPE;
DECLARE message text := btrim(p_text);
BEGIN
  PERFORM live_class_chat_actor(p_actor, p_session);
  IF NOT account_can_act(p_actor, true) THEN RAISE EXCEPTION 'Chat posting is restricted'; END IF;
  IF p_id IS NULL OR message IS NULL OR length(message) NOT BETWEEN 1 AND 300
    OR message ~ '[[:cntrl:]]' THEN RAISE EXCEPTION 'Invalid classroom message'; END IF;

  PERFORM pg_advisory_xact_lock(hashtextextended('live-class-chat:' || p_actor, 0));
  SELECT * INTO previous FROM live_class_chat_messages WHERE id = p_id;
  IF FOUND THEN
    IF (previous.sender_id, previous.session_id, previous.body) IS DISTINCT FROM (p_actor, p_session, message)
      THEN RAISE EXCEPTION 'Message identity conflict'; END IF;
    RETURN;
  END IF;
  IF (SELECT count(*) FROM live_class_chat_messages
      WHERE sender_id = p_actor AND sent_at > now() - interval '10 seconds') >= 5
    OR (SELECT count(*) FROM live_class_chat_messages
      WHERE sender_id = p_actor AND sent_at > now() - interval '1 minute') >= 30
  THEN RAISE EXCEPTION 'Slow down before sending more messages'; END IF;

  INSERT INTO live_class_chat_state(session_id) VALUES (p_session) ON CONFLICT DO NOTHING;
  SELECT paused INTO paused_now FROM live_class_chat_state WHERE session_id = p_session FOR SHARE;
  IF paused_now THEN RAISE EXCEPTION 'The trainer paused chat'; END IF;
  INSERT INTO live_class_chat_messages (id, session_id, sender_id, body)
    VALUES (p_id, p_session, p_actor, message);
END
$$;

CREATE FUNCTION public.moderate_live_class_chat(
  p_actor uuid, p_session uuid, p_action text, p_value boolean, p_message uuid DEFAULT NULL
) RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_temp AS $$
BEGIN
  IF NOT live_class_chat_actor(p_actor, p_session) OR NOT account_can_act(p_actor, true) THEN
    RAISE EXCEPTION 'Only the trainer hosting this class can moderate its chat';
  END IF;
  IF p_action = 'pause' AND p_value IS NOT NULL AND p_message IS NULL THEN
    INSERT INTO live_class_chat_state(session_id, paused) VALUES (p_session, p_value)
      ON CONFLICT (session_id) DO UPDATE SET paused = excluded.paused
      WHERE live_class_chat_state.paused IS DISTINCT FROM excluded.paused;
    IF NOT FOUND THEN RETURN; END IF;
  ELSIF p_action='hide' AND p_value AND p_message IS NOT NULL THEN
    UPDATE live_class_chat_messages SET hidden_at = now()
    WHERE session_id = p_session AND id = p_message AND hidden_at IS NULL;
    IF NOT FOUND THEN RETURN; END IF;
  ELSE RAISE EXCEPTION 'Invalid classroom chat moderation action'; END IF;
  INSERT INTO moderation_actions(actor_id,target_type,target_id,action)
    VALUES (p_actor, 'live_class_chat', coalesce(p_message,p_session)::text, p_action || ':' || p_value);
END
$$;

ALTER TABLE public.content_reports DROP CONSTRAINT content_reports_target_type_check;
ALTER TABLE public.content_reports ADD CONSTRAINT content_reports_target_type_check
  CHECK (target_type IN ('user','trainer','post','comment','message','live_chat'));

CREATE OR REPLACE FUNCTION public.guard_content_report() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_temp AS $$
DECLARE reporter uuid := auth.uid();
DECLARE chat live_class_chat_messages%ROWTYPE;
BEGIN
  IF NEW.target_type = 'live_chat' THEN
    IF current_setting('role',true) IS DISTINCT FROM 'service_role'
      THEN RAISE EXCEPTION 'Verified classroom report required'; END IF;
    reporter := NEW.reporter_id;
  END IF;
  IF reporter IS NULL OR NEW.reporter_id <> reporter OR NEW.status <> 'open'
    OR NEW.review_note IS NOT NULL OR NEW.reviewed_at IS NOT NULL OR NEW.evidence IS NOT NULL
  THEN RAISE EXCEPTION 'Invalid report'; END IF;
  PERFORM pg_advisory_xact_lock(hashtext('report:' || reporter::text));
  IF (SELECT count(*) FROM content_reports WHERE reporter_id=reporter AND created_at>now()-interval '1 day')>=20
    THEN RAISE EXCEPTION 'Report limit reached'; END IF;
  IF NEW.target_type IN ('user','trainer') THEN
    IF NOT EXISTS(SELECT 1 FROM profiles WHERE id=NEW.target_id AND (NEW.target_type='user' OR role='trainer'))
      THEN RAISE EXCEPTION 'Unknown account'; END IF;
  ELSIF NEW.target_type='post' THEN
    SELECT text INTO NEW.evidence FROM posts WHERE id=NEW.target_id AND NOT is_hidden
      AND (visibility='public' OR can_see_trybe(trybe) OR trybe='coach-'||reporter::text);
  ELSIF NEW.target_type='comment' THEN
    SELECT c.text INTO NEW.evidence FROM post_comments c JOIN posts p ON p.id=c.post_id
      WHERE c.id=NEW.target_id AND can_see_trybe(p.trybe);
  ELSIF NEW.target_type='live_chat' THEN
    SELECT * INTO chat FROM live_class_chat_messages
      WHERE id = NEW.target_id AND hidden_at IS NULL
        AND sent_at > now() - interval '24 hours' AND sender_id <> reporter;
    IF FOUND AND live_class_chat_visible(reporter, chat.sender_id) THEN
      PERFORM live_class_chat_actor(reporter, chat.session_id);
      NEW.evidence := chat.body;
    END IF;
  ELSE
    SELECT text INTO NEW.evidence FROM messages WHERE id=NEW.target_id AND reporter IN(sender_id,recipient_id);
  END IF;
  IF NEW.target_type IN ('post','comment','message','live_chat') AND NEW.evidence IS NULL
    THEN RAISE EXCEPTION 'Cannot report inaccessible content'; END IF;
  NEW.created_at := now();
  RETURN NEW;
END
$$;

CREATE FUNCTION public.report_live_class_chat(
  p_actor uuid, p_session uuid, p_message uuid, p_reason text, p_details text
) RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_temp AS $$
BEGIN
  PERFORM live_class_chat_actor(p_actor, p_session);
  IF NOT EXISTS (SELECT 1 FROM live_class_chat_messages
      WHERE session_id = p_session AND id = p_message AND hidden_at IS NULL
        AND sender_id <> p_actor AND live_class_chat_visible(p_actor,sender_id))
    THEN RAISE EXCEPTION 'Cannot report inaccessible content'; END IF;
  PERFORM pg_advisory_xact_lock(hashtext('report:' || p_actor::text));
  IF EXISTS (SELECT 1 FROM content_reports
      WHERE reporter_id = p_actor AND target_type = 'live_chat' AND target_id = p_message) THEN RETURN; END IF;
  INSERT INTO content_reports(reporter_id, target_type, target_id, reason, details)
    VALUES (p_actor, 'live_chat', p_message, p_reason, p_details);
END
$$;

CREATE FUNCTION public.purge_live_class_chat() RETURNS void
LANGUAGE sql SECURITY DEFINER SET search_path = public, pg_temp AS $$
  DELETE FROM live_class_chat_messages WHERE id IN (
    SELECT id FROM live_class_chat_messages WHERE sent_at < now() - interval '24 hours'
    ORDER BY sent_at LIMIT 2000 FOR UPDATE SKIP LOCKED
  );
  DELETE FROM live_class_chat_state WHERE session_id IN (
    SELECT c.session_id FROM live_class_chat_state c JOIN live_sessions s ON s.id = c.session_id
    WHERE s.starts_at < now() - interval '24 hours' ORDER BY s.starts_at LIMIT 2000 FOR UPDATE OF c SKIP LOCKED
  );
$$;

REVOKE ALL ON FUNCTION public.live_class_chat_actor(uuid,uuid), public.live_class_chat_visible(uuid,uuid),
  public.read_live_class_chat(uuid,uuid), public.send_live_class_chat(uuid,uuid,uuid,text),
  public.moderate_live_class_chat(uuid,uuid,text,boolean,uuid), public.report_live_class_chat(uuid,uuid,uuid,text,text),
  public.purge_live_class_chat()
FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.read_live_class_chat(uuid,uuid), public.send_live_class_chat(uuid,uuid,uuid,text),
  public.moderate_live_class_chat(uuid,uuid,text,boolean,uuid), public.report_live_class_chat(uuid,uuid,uuid,text,text),
  public.purge_live_class_chat()
TO service_role;

COMMIT;
