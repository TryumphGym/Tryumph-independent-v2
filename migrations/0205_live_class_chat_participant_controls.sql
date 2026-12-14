BEGIN;

-- Reuse the existing room-local moderation state and its retention job.
ALTER TABLE public.live_class_chat_state
  ADD COLUMN muted_user_ids uuid[] NOT NULL DEFAULT ARRAY[]::uuid[];

CREATE OR REPLACE FUNCTION public.read_live_class_chat(p_actor uuid, p_session uuid)
RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = public, pg_temp AS $$
DECLARE host boolean := live_class_chat_actor(p_actor, p_session);
DECLARE muted uuid[] := coalesce((SELECT muted_user_ids FROM live_class_chat_state WHERE session_id=p_session), ARRAY[]::uuid[]);
BEGIN
  RETURN jsonb_build_object(
    'isHost', host,
    'paused', coalesce((SELECT paused FROM live_class_chat_state WHERE session_id=p_session), false),
    'canSend', account_can_act(p_actor, true) AND NOT (p_actor=ANY(muted)),
    'muted', p_actor=ANY(muted),
    'mutedParticipants', CASE WHEN host THEN to_jsonb(muted) ELSE '[]'::jsonb END,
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

CREATE OR REPLACE FUNCTION public.send_live_class_chat(p_actor uuid, p_session uuid, p_id uuid, p_text text)
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_temp AS $$
DECLARE paused_now boolean; muted uuid[]; previous live_class_chat_messages%ROWTYPE;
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
  SELECT paused, muted_user_ids INTO paused_now, muted FROM live_class_chat_state WHERE session_id = p_session FOR SHARE;
  IF paused_now THEN RAISE EXCEPTION 'The trainer paused chat'; END IF;
  IF p_actor=ANY(muted) THEN RAISE EXCEPTION 'The trainer muted your class text chat'; END IF;
  INSERT INTO live_class_chat_messages (id, session_id, sender_id, body)
    VALUES (p_id, p_session, p_actor, message);
END
$$;

CREATE FUNCTION public.set_live_class_chat_mute(
  p_actor uuid, p_session uuid, p_participant uuid, p_muted boolean
) RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path=public,pg_temp AS $$
BEGIN
  IF NOT live_class_chat_actor(p_actor,p_session) OR NOT account_can_act(p_actor,true) THEN
    RAISE EXCEPTION 'Only the trainer hosting this class can moderate its chat';
  END IF;
  IF p_participant IS NULL OR p_participant=p_actor OR p_muted IS NULL THEN
    RAISE EXCEPTION 'Invalid classroom chat participant';
  END IF;
  IF p_muted THEN PERFORM live_class_chat_actor(p_participant,p_session); END IF;

  INSERT INTO live_class_chat_state(session_id) VALUES (p_session) ON CONFLICT DO NOTHING;
  UPDATE live_class_chat_state SET muted_user_ids=CASE WHEN p_muted
    THEN array_append(muted_user_ids,p_participant) ELSE array_remove(muted_user_ids,p_participant) END
  WHERE session_id=p_session AND p_muted IS DISTINCT FROM (p_participant=ANY(muted_user_ids));
  IF NOT FOUND THEN RETURN; END IF;
  INSERT INTO moderation_actions(actor_id,target_type,target_id,action)
    VALUES (p_actor,'live_class_chat',p_session::text,
      CASE WHEN p_muted THEN 'mute:' ELSE 'unmute:' END||p_participant);
END
$$;

REVOKE ALL ON FUNCTION public.set_live_class_chat_mute(uuid,uuid,uuid,boolean)
  FROM PUBLIC,anon,authenticated,service_role;
GRANT EXECUTE ON FUNCTION public.set_live_class_chat_mute(uuid,uuid,uuid,boolean) TO service_role;
COMMIT;
