BEGIN;
-- The existing report ID and UUID target contract remain unchanged for all
-- existing content types. Group reports carry a separate textual Trybe key.
ALTER TABLE public.content_reports ADD COLUMN trybe_id text;
ALTER TABLE public.content_reports DROP CONSTRAINT content_reports_target_type_check;
ALTER TABLE public.content_reports ADD CONSTRAINT content_reports_target_type_check
 CHECK(target_type IN ('user','trainer','post','comment','message','live_chat','trainer_review','trybe'));
ALTER TABLE public.content_reports ADD CONSTRAINT content_reports_trybe_target_check
 CHECK ((target_type='trybe' AND trybe_id IS NOT NULL AND char_length(trybe_id) BETWEEN 1 AND 150)
 OR (target_type<>'trybe' AND trybe_id IS NULL));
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
CREATE FUNCTION public.report_trybe_for_account(p_owner uuid,p_trybe text,p_reason text,p_details text)
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $report$
BEGIN
 IF p_owner IS NULL OR p_owner IS DISTINCT FROM auth.uid() OR NOT public.account_can_act(p_owner,false)
 THEN RAISE EXCEPTION 'Report unavailable' USING ERRCODE='42501'; END IF;
 IF p_trybe IS NULL OR char_length(p_trybe) NOT BETWEEN 1 AND 150 THEN RAISE EXCEPTION 'Report unavailable' USING ERRCODE='22023'; END IF;
 INSERT INTO public.content_reports(reporter_id,target_type,target_id,trybe_id,reason,details)
 VALUES(p_owner,'trybe',gen_random_uuid(),p_trybe,p_reason,coalesce(p_details,''));
END;
$report$;
REVOKE ALL ON FUNCTION public.report_trybe_for_account(uuid,text,text,text) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.report_trybe_for_account(uuid,text,text,text) TO authenticated;
COMMIT;
