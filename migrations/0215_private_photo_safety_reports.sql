BEGIN;
ALTER TABLE public.content_reports DROP CONSTRAINT content_reports_target_type_check;
ALTER TABLE public.content_reports ADD CONSTRAINT content_reports_target_type_check
 CHECK(target_type IN ('user','trainer','post','comment','message','live_chat','trainer_review','trybe','store_listing','progress_photo'));

-- The safety desk receives a reason and opaque reference without photo bytes,
-- a path, partner notes, or authority to read the Storage object.
CREATE OR REPLACE FUNCTION public.guard_content_report() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_temp AS $$
DECLARE reporter uuid := auth.uid();
DECLARE chat live_class_chat_messages%ROWTYPE;
BEGIN
  IF NEW.target_type IN ('live_chat','progress_photo') THEN
    IF current_setting('role',true) IS DISTINCT FROM 'service_role' THEN
      IF NEW.target_type = 'live_chat' THEN
        RAISE EXCEPTION 'Verified classroom report required';
      END IF;
      RAISE EXCEPTION 'Verified report required';
    END IF;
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
  ELSIF NEW.target_type='progress_photo' THEN
    IF NEW.details<>'' OR NOT EXISTS (
      SELECT 1 FROM public.member_progress_photo_grants g
      JOIN storage.objects o ON o.id=g.object_id AND o.version=g.object_version
        AND o.bucket_id='member-progress-photos' AND o.name=g.member_id::text||'/'||g.photo_key
      WHERE g.object_id=NEW.target_id AND g.trainer_id=reporter
        AND public.private_photo_coach_allowed(g.member_id,reporter)
    ) THEN RAISE EXCEPTION 'Cannot report inaccessible content'; END IF;
    NEW.evidence:='Shared progress photo flagged. No image or private notes attached.';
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


CREATE FUNCTION public.report_shared_progress_photo(p_trainer uuid,p_member uuid,p_key text,p_reason text)
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
DECLARE ref uuid;
BEGIN
  PERFORM public.authorize_coach_private_photo(p_trainer,p_member,p_key,false);
  SELECT object_id INTO ref FROM public.member_progress_photo_grants
    WHERE member_id=p_member AND trainer_id=p_trainer AND photo_key=p_key;
  IF ref IS NULL THEN RAISE EXCEPTION 'Cannot report inaccessible content'; END IF;
  PERFORM pg_advisory_xact_lock(hashtext('report:'||p_trainer::text));
  IF EXISTS(SELECT 1 FROM public.content_reports WHERE reporter_id=p_trainer
    AND target_type='progress_photo' AND target_id=ref AND status IN ('open','reviewing')) THEN RETURN; END IF;
  INSERT INTO public.content_reports(reporter_id,target_type,target_id,reason)
    VALUES(p_trainer,'progress_photo',ref,p_reason);
END;
$$;
REVOKE ALL ON FUNCTION public.report_shared_progress_photo(uuid,uuid,text,text)
  FROM PUBLIC,anon,authenticated,service_role;
GRANT EXECUTE ON FUNCTION public.report_shared_progress_photo(uuid,uuid,text,text) TO service_role;
COMMIT;
