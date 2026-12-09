BEGIN;
-- Listing-level holds are independent of trainer-selected publication.
-- Existing listings remain unchanged until reviewed.
ALTER TABLE public.trainer_store_items ADD COLUMN moderation_held boolean NOT NULL DEFAULT false;
ALTER TABLE public.trainer_store_items ADD CONSTRAINT held_store_listing_unpublished
 CHECK (NOT moderation_held OR NOT published);

CREATE FUNCTION tryumph_internal.guard_store_listing_hold()
RETURNS trigger LANGUAGE plpgsql SET search_path='' AS $$
BEGIN
 IF current_user IN ('authenticated','anon') THEN
   IF TG_OP='DELETE' THEN
     IF OLD.moderation_held THEN RAISE EXCEPTION 'Listing is under moderation review' USING ERRCODE='42501'; END IF;
     RETURN OLD;
   ELSIF TG_OP='INSERT' THEN
     IF NEW.moderation_held THEN RAISE EXCEPTION 'Listing moderation is restricted' USING ERRCODE='42501'; END IF;
   ELSE
     IF NEW.moderation_held IS DISTINCT FROM OLD.moderation_held
       OR (OLD.moderation_held AND (NEW.published OR NEW.id IS DISTINCT FROM OLD.id OR NEW.trainer_id IS DISTINCT FROM OLD.trainer_id))
     THEN RAISE EXCEPTION 'Listing is under moderation review' USING ERRCODE='42501'; END IF;
   END IF;
 END IF;
 IF TG_OP='DELETE' THEN RETURN OLD; END IF;
 RETURN NEW;
END;
$$;
CREATE TRIGGER guard_store_listing_hold
 BEFORE INSERT OR UPDATE OR DELETE ON public.trainer_store_items
 FOR EACH ROW EXECUTE FUNCTION tryumph_internal.guard_store_listing_hold();
REVOKE ALL ON FUNCTION tryumph_internal.guard_store_listing_hold() FROM PUBLIC,anon,authenticated,service_role;

ALTER TABLE public.content_reports DROP CONSTRAINT content_reports_target_type_check;
ALTER TABLE public.content_reports ADD CONSTRAINT content_reports_target_type_check
 CHECK(target_type IN ('user','trainer','post','comment','message','live_chat','trainer_review','trybe','store_listing'));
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

CREATE FUNCTION public.moderate_store_listing(p_report uuid,p_hold boolean,p_note text)
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
DECLARE actor uuid:=auth.uid(); listing uuid; target_owner uuid; currently_held boolean;
BEGIN
 IF actor IS NULL OR NOT public.has_role(actor,'admin') OR NOT public.account_can_act(actor,false)
 OR p_hold IS NULL OR p_note IS NULL OR char_length(btrim(p_note)) NOT BETWEEN 1 AND 900
 THEN RAISE EXCEPTION 'Authorized listing review and reason required' USING ERRCODE='42501'; END IF;
 SELECT target_id INTO listing FROM public.content_reports
 WHERE id=p_report AND target_type='store_listing' FOR UPDATE;
 IF listing IS NULL THEN RAISE EXCEPTION 'Store listing report not found'; END IF;
 SELECT trainer_id,moderation_held INTO target_owner,currently_held FROM public.trainer_store_items WHERE id=listing FOR UPDATE;
 IF target_owner IS NULL OR target_owner=actor THEN RAISE EXCEPTION 'Independent listing review required'; END IF;
 IF currently_held=p_hold THEN RAISE EXCEPTION 'Listing already has requested moderation state'; END IF;
 UPDATE public.trainer_store_items SET moderation_held=p_hold,published=false WHERE id=listing;
 -- Restore removes the hold, but never publishes the trainer's content.
 -- Existing report review auditing records actor, reason and decision.
 PERFORM public.review_content_report(p_report,'reviewing',
   CASE WHEN p_hold THEN 'Listing held: ' ELSE 'Listing hold released; remains unpublished: ' END || btrim(p_note));
END;
$$;
REVOKE ALL ON FUNCTION public.moderate_store_listing(uuid,boolean,text) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.moderate_store_listing(uuid,boolean,text) TO authenticated;
COMMIT;
