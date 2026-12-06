BEGIN;

ALTER TABLE public.reviews
  ADD COLUMN participation_kind text CHECK (participation_kind IN ('live','subscriber_live','private')),
  ADD COLUMN participation_ref text,
  ADD COLUMN hidden boolean NOT NULL DEFAULT false,
  ADD COLUMN reply_hidden boolean NOT NULL DEFAULT false,
  ADD CONSTRAINT verified_trainer_review_provenance
    CHECK ((participation_kind IS NULL AND participation_ref IS NULL) OR
      (participation_kind IS NOT NULL AND participation_ref IS NOT NULL AND author_id IS NOT NULL));

-- Preserve legacy rows without representing them as verified. Participant IDs
-- and room/booking references are never exposed to browsers or coaches.
CREATE UNIQUE INDEX verified_trainer_review_author
  ON public.reviews (trainer_id,author_id) WHERE participation_kind IS NOT NULL;
CREATE INDEX verified_trainer_review_recent
  ON public.reviews (trainer_id,created_at DESC,id DESC)
  WHERE participation_kind IS NOT NULL AND NOT hidden;
DROP POLICY IF EXISTS reviews_read ON public.reviews;
DROP POLICY IF EXISTS reviews_insert ON public.reviews;
REVOKE ALL ON public.reviews FROM PUBLIC,anon,authenticated;

CREATE FUNCTION public.trainer_review_participation(p_member uuid,p_trainer uuid)
RETURNS TABLE (kind text, reference text)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path=public,pg_temp AS $$
  SELECT evidence.kind,evidence.reference FROM (
    SELECT 'live'::text AS kind, s.id::text AS reference, a.first_joined_at AS verified_at
    FROM live_room_access a JOIN live_sessions s ON s.id=a.session_id
    WHERE a.user_id=p_member AND s.trainer_id=p_trainer
      AND a.first_joined_at IS NOT NULL AND a.first_joined_at<=now()
    UNION ALL
    SELECT 'subscriber_live',s.id::text,a.attended_at
    FROM subscriber_live_access a JOIN live_sessions s ON s.id=a.session_id
    WHERE a.user_id=p_member AND s.trainer_id=p_trainer
      AND a.attended_at IS NOT NULL AND a.attended_at<=now()
    UNION ALL
    SELECT 'private',b.checkout_id,b.delivered_at
    FROM private_session_access b
    WHERE b.member_id=p_member AND b.trainer_id=p_trainer AND b.payment_version=2
      AND b.both_present_at IS NOT NULL AND b.delivered_at IS NOT NULL AND b.delivered_at<=now()
  ) evidence ORDER BY evidence.verified_at DESC,evidence.kind,evidence.reference LIMIT 1
$$;

CREATE FUNCTION public.trainer_review_can_submit(p_member uuid,p_trainer uuid)
RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path=public,pg_temp AS $$
  SELECT p_member IS NOT NULL AND p_trainer IS NOT NULL AND p_member<>p_trainer
  AND EXISTS(SELECT 1 FROM profiles WHERE id=p_member AND role='member')
  AND trainer_is_eligible(p_trainer,false) AND account_can_act(p_member)
  AND live_class_chat_visible(p_member,p_trainer)
  AND EXISTS(SELECT 1 FROM trainer_review_participation(p_member,p_trainer))
  AND NOT EXISTS(SELECT 1 FROM reviews WHERE trainer_id=p_trainer::text
    AND author_id=p_member AND participation_kind IS NOT NULL)
$$;

CREATE FUNCTION public.read_trainer_reviews(p_trainer uuid,p_before uuid DEFAULT NULL)
RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path=public,pg_temp AS $$
DECLARE viewer uuid := auth.uid();
DECLARE cutoff timestamptz;
DECLARE review_list jsonb;
BEGIN
  IF NOT trainer_is_eligible(p_trainer,false) THEN
    RETURN jsonb_build_object('reviews','[]'::jsonb,'can_submit',false,'has_more',false);
  END IF;
  IF p_before IS NOT NULL THEN
    SELECT created_at INTO cutoff FROM reviews
    WHERE id=p_before AND trainer_id=p_trainer::text AND participation_kind IS NOT NULL;
    IF cutoff IS NULL THEN RAISE EXCEPTION 'Unknown review page'; END IF;
  END IF;
  SELECT coalesce(jsonb_agg(jsonb_build_object(
    'id',r.id,'stars',r.stars,'text',r.text,
    'reply',CASE WHEN r.reply_hidden THEN NULL ELSE r.reply END,
    'can_reply',coalesce(viewer=p_trainer AND account_can_act(viewer)
      AND r.reply IS NULL AND NOT r.reply_hidden,false),
    'created_at',r.created_at
  ) ORDER BY r.created_at DESC,r.id DESC),'[]'::jsonb) INTO review_list
  FROM (SELECT * FROM reviews r WHERE r.trainer_id=p_trainer::text
    AND r.participation_kind IS NOT NULL AND NOT r.hidden
    AND live_class_chat_visible(viewer,r.author_id)
    AND (cutoff IS NULL OR (r.created_at,r.id)<(cutoff,p_before))
    ORDER BY r.created_at DESC,r.id DESC LIMIT 21) r;
  RETURN jsonb_build_object('reviews', review_list - 20,
    'can_submit',trainer_review_can_submit(viewer,p_trainer),
    'has_more',jsonb_array_length(review_list)>20);
END
$$;

CREATE FUNCTION public.submit_trainer_review(p_trainer uuid,p_stars integer,p_text text)
RETURNS uuid LANGUAGE plpgsql SECURITY DEFINER SET search_path=public,pg_temp AS $$
DECLARE reviewer uuid := auth.uid();
DECLARE provenance record;
DECLARE result uuid;
BEGIN
  IF p_stars IS NULL OR p_stars NOT BETWEEN 1 AND 5 OR p_text IS NULL
    OR length(trim(p_text)) NOT BETWEEN 1 AND 2000
  THEN RAISE EXCEPTION 'A rating from 1 to 5 and review text are required'; END IF;
  IF NOT trainer_review_can_submit(reviewer,p_trainer) THEN
    RAISE EXCEPTION 'Verified participation and one review per trainer required';
  END IF;
  SELECT * INTO provenance FROM trainer_review_participation(reviewer,p_trainer);
  IF NOT FOUND THEN RAISE EXCEPTION 'Verified participation required'; END IF;
  INSERT INTO reviews(trainer_id,author_id,author_name,stars,text,participation_kind,participation_ref)
  VALUES(p_trainer::text,reviewer,'Verified participant',p_stars,trim(p_text),provenance.kind,provenance.reference)
  ON CONFLICT (trainer_id,author_id) WHERE participation_kind IS NOT NULL DO NOTHING
  RETURNING id INTO result;
  IF result IS NULL THEN RAISE EXCEPTION 'One review per trainer required'; END IF;
  RETURN result;
END
$$;

CREATE FUNCTION public.reply_to_trainer_review(p_review uuid,p_text text)
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path=public,pg_temp AS $$
DECLARE trainer uuid := auth.uid();
BEGIN
  IF trainer IS NULL OR NOT trainer_is_eligible(trainer,false) OR NOT account_can_act(trainer)
    OR p_text IS NULL OR length(trim(p_text)) NOT BETWEEN 1 AND 2000
  THEN RAISE EXCEPTION 'Current trainer eligibility and response text required'; END IF;
  UPDATE reviews SET reply=trim(p_text) WHERE id=p_review AND trainer_id=trainer::text
    AND participation_kind IS NOT NULL AND NOT hidden AND NOT reply_hidden
    AND live_class_chat_visible(trainer,author_id) AND reply IS NULL;
  IF NOT FOUND THEN RAISE EXCEPTION 'Only the reviewed trainer may respond once to a visible review'; END IF;
END
$$;

CREATE FUNCTION public.moderate_trainer_review(p_report uuid,p_part text,p_hide boolean,p_note text)
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path=public,pg_temp AS $$
DECLARE reviewer uuid := auth.uid();
DECLARE target uuid;
BEGIN
  IF NOT has_role(reviewer,'admin') OR p_part IS NULL OR p_part NOT IN ('review','reply')
    OR p_hide IS NULL OR p_note IS NULL OR length(trim(p_note)) NOT BETWEEN 1 AND 2000
  THEN RAISE EXCEPTION 'Admin moderation and a reason required'; END IF;
  SELECT target_id INTO target FROM content_reports WHERE id=p_report AND target_type='trainer_review';
  UPDATE reviews SET hidden=CASE WHEN p_part='review' THEN p_hide ELSE hidden END,
    reply_hidden=CASE WHEN p_part='reply' THEN p_hide ELSE reply_hidden END
    WHERE id=target AND participation_kind IS NOT NULL
      AND reviewer<>author_id AND reviewer::text<>trainer_id
      AND (p_part<>'reply' OR reply IS NOT NULL);
  IF NOT FOUND THEN RAISE EXCEPTION 'Independent moderation of a reported review is required'; END IF;
  INSERT INTO moderation_actions(actor_id,target_type,target_id,action,note)
    VALUES(reviewer,'trainer_review',target::text,p_part||CASE WHEN p_hide THEN ':hide' ELSE ':restore' END,trim(p_note));
END
$$;

REVOKE ALL ON FUNCTION public.trainer_review_participation(uuid,uuid),
  public.trainer_review_can_submit(uuid,uuid),public.read_trainer_reviews(uuid,uuid),
  public.submit_trainer_review(uuid,int,text),public.reply_to_trainer_review(uuid,text),
  public.moderate_trainer_review(uuid,text,boolean,text) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.read_trainer_reviews(uuid,uuid) TO anon,authenticated;
GRANT EXECUTE ON FUNCTION public.submit_trainer_review(uuid,int,text),public.reply_to_trainer_review(uuid,text),
  public.moderate_trainer_review(uuid,text,boolean,text) TO authenticated;

ALTER TABLE public.content_reports DROP CONSTRAINT content_reports_target_type_check;
ALTER TABLE public.content_reports ADD CONSTRAINT content_reports_target_type_check
  CHECK (target_type IN ('user','trainer','post','comment','message','live_chat','trainer_review'));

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
