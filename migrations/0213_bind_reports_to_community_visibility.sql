BEGIN;

-- Reporting stores a limited evidence snapshot. Apply the same current
-- audience, media, visibility and block checks before making that copy.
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
  ELSIF NEW.target_type='trybe' THEN
    IF NOT account_can_act(reporter,false) THEN RAISE EXCEPTION 'Report unavailable'; END IF;
    SELECT 'Trybe: '||t.name INTO NEW.evidence FROM public.trybes t
      WHERE t.id=NEW.trybe_id AND (t.admission_mode='public' OR can_see_trybe(t.id));
    IF NEW.evidence IS NULL THEN RAISE EXCEPTION 'Cannot report inaccessible content'; END IF;
    NEW.target_id:=NEW.id;
  ELSIF NEW.target_type='store_listing' THEN
    IF NOT account_can_act(reporter,false) THEN RAISE EXCEPTION 'Report unavailable'; END IF;
    SELECT concat('Listing: ',left(s.title,160),E'\nDescription: ',left(s.description,1000),E'\nSeller URL: ',left(s.external_url,500))
      INTO NEW.evidence FROM public.trainer_store_items s
      WHERE s.id=NEW.target_id AND s.published AND NOT s.moderation_held
        AND s.trainer_id<>reporter AND public.trainer_is_eligible(s.trainer_id,false);
    IF NEW.evidence IS NULL THEN RAISE EXCEPTION 'Cannot report inaccessible content'; END IF;
  ELSIF NEW.target_type='post' THEN
    SELECT p.text INTO NEW.evidence FROM posts p WHERE p.id=NEW.target_id AND NOT p.is_hidden
      AND creator_can_read_post(reporter,p.id);
  ELSIF NEW.target_type='comment' THEN
    SELECT c.text INTO NEW.evidence FROM post_comments c JOIN posts p ON p.id=c.post_id
      WHERE c.id=NEW.target_id AND NOT p.is_hidden AND NOT c.is_hidden
        AND creator_can_read_post(reporter,p.id) AND live_class_chat_visible(reporter,c.author_id);
  ELSIF NEW.target_type='live_chat' THEN
    SELECT * INTO chat FROM live_class_chat_messages
      WHERE id = NEW.target_id AND hidden_at IS NULL
        AND sent_at > now() - interval '24 hours' AND sender_id <> reporter;
    IF FOUND AND live_class_chat_visible(reporter, chat.sender_id) THEN
      PERFORM live_class_chat_actor(reporter, chat.session_id);
      NEW.evidence := chat.body;
    END IF;
  ELSIF NEW.target_type='trainer_review' THEN
    SELECT concat('Rating: ',r.stars,'/5',E'\nReview: ',r.text,
      CASE WHEN r.reply IS NOT NULL AND NOT r.reply_hidden THEN E'\nTrainer response: '||r.reply ELSE '' END)
    INTO NEW.evidence FROM reviews r JOIN profiles p ON p.id::text=r.trainer_id
    WHERE r.id=NEW.target_id AND r.participation_kind IS NOT NULL AND NOT r.hidden
      AND account_can_act(reporter) AND trainer_is_eligible(p.id,false)
      AND live_class_chat_visible(reporter,r.author_id);
  ELSE
    SELECT text INTO NEW.evidence FROM messages WHERE id=NEW.target_id AND reporter IN(sender_id,recipient_id);
  END IF;
  IF NEW.target_type IN ('post','comment','message','live_chat','trainer_review') AND NEW.evidence IS NULL
    THEN RAISE EXCEPTION 'Cannot report inaccessible content'; END IF;
  NEW.created_at := now();
  RETURN NEW;
END
$$;

COMMIT;
