BEGIN;
-- Draft opt-in, not automatic private appointments. Commercial enablement is
-- a separate founder-approved decision; no existing subscription is changed.
ALTER TABLE public.creator_tier_policy ADD COLUMN coaching_benefits_enabled boolean NOT NULL DEFAULT false;
ALTER FUNCTION public.save_creator_tier_draft(smallint,text,text,integer,jsonb) RENAME TO save_creator_tier_draft_v78;
REVOKE ALL ON FUNCTION public.save_creator_tier_draft_v78(smallint,text,text,integer,jsonb) FROM PUBLIC,anon,authenticated,service_role;
CREATE FUNCTION public.save_creator_tier_draft(p_tier smallint,p_title text,p_description text,p_price integer,p_benefits jsonb)
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
DECLARE allowance integer;
BEGIN
 IF p_benefits ? 'coachingCheckIns' THEN
  IF jsonb_typeof(p_benefits->'coachingCheckIns') IS DISTINCT FROM 'number'
   OR p_benefits->>'coachingCheckIns' !~ '^(0|[1-9]|10)$'
  THEN RAISE EXCEPTION 'Choose a whole written coaching check-in allowance from 0 to 10'; END IF;
  allowance:=(p_benefits->>'coachingCheckIns')::integer;
 END IF;
 PERFORM public.save_creator_tier_draft_v78(p_tier,p_title,p_description,p_price,p_benefits-'coachingCheckIns');
 IF allowance IS NOT NULL THEN
  UPDATE public.creator_tier_drafts SET benefits=jsonb_set(benefits,'{coachingCheckIns}',to_jsonb(allowance))
  WHERE trainer_id=auth.uid() AND tier_no=p_tier;
 END IF;
END;
$$;
REVOKE ALL ON FUNCTION public.save_creator_tier_draft(smallint,text,text,integer,jsonb) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.save_creator_tier_draft(smallint,text,text,integer,jsonb) TO authenticated;
CREATE OR REPLACE FUNCTION public.creator_tier_price_allowed(p_price integer, p_benefits jsonb)
RETURNS boolean LANGUAGE sql STABLE SET search_path = public, pg_temp AS $$
 SELECT EXISTS (
   SELECT 1 FROM creator_commerce c CROSS JOIN creator_tier_policy p
   WHERE c.singleton AND p.singleton
     AND (coalesce(p_benefits->>'coachingCheckIns','0')='0' OR p.coaching_benefits_enabled)
     AND p_price <= c.max_price_cents
     AND p_price >= greatest(c.min_price_cents, CASE (p_benefits->>'liveClassesPerMonth')::integer
       WHEN 4 THEN p.four_class_min_cents WHEN 8 THEN p.eight_class_min_cents
       WHEN -1 THEN p.unlimited_min_cents ELSE 50 END)
 );
$$;

CREATE TABLE public.membership_coaching_requests (
 id uuid PRIMARY KEY,
 member_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
 trainer_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
 receipt_id uuid NOT NULL REFERENCES public.creator_receipts(id) ON DELETE CASCADE,
 question text,
 state text NOT NULL DEFAULT 'pending' CHECK(state IN ('pending','fulfilled','withdrawn')),
 created_at timestamptz NOT NULL DEFAULT now(),
 fulfilled_at timestamptz,
 CHECK(member_id<>trainer_id),
 CHECK((state='withdrawn' AND question IS NULL) OR (state<>'withdrawn' AND question IS NOT NULL AND length(btrim(question)) BETWEEN 1 AND 1200)),
 CHECK((state='fulfilled')=(fulfilled_at IS NOT NULL))
);
CREATE INDEX membership_coaching_member_history ON public.membership_coaching_requests(member_id,created_at DESC,id);
CREATE INDEX membership_coaching_trainer_queue ON public.membership_coaching_requests(trainer_id,created_at,id) WHERE state='pending';
CREATE INDEX membership_coaching_receipt ON public.membership_coaching_requests(receipt_id);
ALTER TABLE public.membership_coaching_requests ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.membership_coaching_requests FROM PUBLIC,anon,authenticated,service_role;

CREATE FUNCTION tryumph_internal.membership_coaching_pair_allowed(p_member uuid,p_trainer uuid)
RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path='' AS $$
 SELECT p_member<>p_trainer AND public.account_can_act(p_member,false)
  AND EXISTS(SELECT 1 FROM public.profiles WHERE id=p_member AND role='member')
  AND public.trainer_is_eligible(p_trainer,false)
  AND NOT EXISTS(SELECT 1 FROM public.message_controls WHERE blocked AND
   ((user_id=p_member AND other_id=p_trainer) OR (user_id=p_trainer AND other_id=p_member)))
  AND NOT EXISTS(SELECT 1 FROM public.creator_offers WHERE trainer_id=p_trainer AND blocked)
$$;
CREATE FUNCTION tryumph_internal.membership_coaching_receipt_valid(p_receipt uuid,p_member uuid,p_trainer uuid)
RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path='' AS $$
 SELECT EXISTS(SELECT 1 FROM public.creator_receipts r JOIN public.creator_orders o ON o.id=r.order_id
 JOIN public.creator_prices p ON p.trainer_id=o.trainer_id AND p.revision=o.revision
 WHERE r.id=p_receipt AND r.user_id=p_member AND r.trainer_id=p_trainer AND r.fulfillable
 AND NOT r.refund_pending AND r.refunded_cents=0 AND r.period_start<=now()
 AND p.tier_benefits->>'coachingCheckIns' ~ '^([1-9]|10)$'
 AND NOT EXISTS(SELECT 1 FROM public.creator_disputes d WHERE d.order_id=r.id AND d.status IN ('open','lost')))
$$;
CREATE FUNCTION tryumph_internal.current_membership_coaching_receipt(p_member uuid,p_trainer uuid)
RETURNS TABLE(receipt_id uuid,allowance integer,period_end timestamptz)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path='' AS $$
 SELECT r.id,(p.tier_benefits->>'coachingCheckIns')::integer,r.period_end
 FROM public.creator_receipts r JOIN public.creator_orders o ON o.id=r.order_id
 JOIN public.creator_prices p ON p.trainer_id=o.trainer_id AND p.revision=o.revision
 WHERE r.user_id=p_member AND r.trainer_id=p_trainer AND r.period_end>now()
 AND tryumph_internal.membership_coaching_receipt_valid(r.id,p_member,p_trainer)
 ORDER BY r.period_end DESC,r.id LIMIT 1
$$;
CREATE FUNCTION tryumph_internal.membership_coaching_used(p_receipt uuid)
RETURNS integer LANGUAGE sql STABLE SECURITY DEFINER SET search_path='' AS $$
 SELECT count(*)::integer FROM public.membership_coaching_requests q
 JOIN public.creator_receipts used ON used.id=q.receipt_id
 JOIN public.creator_receipts selected ON selected.id=p_receipt
 WHERE q.state IN ('pending','fulfilled') AND used.order_id=selected.order_id AND used.period_start=selected.period_start
$$;

CREATE FUNCTION public.my_membership_coaching_status(p_owner uuid,p_trainer uuid)
RETURNS TABLE(allowance integer,remaining integer,period_end timestamptz,relationship_active boolean)
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path='' AS $$
BEGIN
 IF p_owner IS NULL OR p_owner IS DISTINCT FROM auth.uid() THEN RAISE EXCEPTION 'Expected member account required' USING ERRCODE='42501'; END IF;
 IF NOT coalesce(tryumph_internal.membership_coaching_pair_allowed(p_owner,p_trainer),false) THEN RETURN; END IF;
 RETURN QUERY SELECT r.allowance,greatest(0,r.allowance-tryumph_internal.membership_coaching_used(r.receipt_id)),r.period_end,
 EXISTS(SELECT 1 FROM public.coaching_relationships c WHERE c.member_id=p_owner AND c.trainer_id=p_trainer AND c.state='active')
 FROM tryumph_internal.current_membership_coaching_receipt(p_owner,p_trainer) r;
END;
$$;

CREATE FUNCTION public.request_membership_coaching(p_owner uuid,p_trainer uuid,p_request uuid,p_question text)
RETURNS uuid LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
DECLARE entitlement record; clean text:=btrim(p_question);
BEGIN
 IF p_owner IS NULL OR p_owner IS DISTINCT FROM auth.uid() OR p_request IS NULL OR clean IS NULL OR length(clean) NOT BETWEEN 1 AND 1200
 OR NOT coalesce(tryumph_internal.membership_coaching_pair_allowed(p_owner,p_trainer),false)
 THEN RAISE EXCEPTION 'Membership coaching unavailable' USING ERRCODE='42501'; END IF;
 PERFORM 1 FROM public.coaching_relationships WHERE member_id=p_owner AND trainer_id=p_trainer AND state='active' FOR SHARE;
 IF NOT FOUND THEN RAISE EXCEPTION 'An active coaching relationship is required'; END IF;
 PERFORM pg_advisory_xact_lock(hashtextextended('membership-coaching:'||p_owner||':'||p_trainer,0));
 IF EXISTS(SELECT 1 FROM public.membership_coaching_requests WHERE id=p_request) THEN
  IF EXISTS(SELECT 1 FROM public.membership_coaching_requests WHERE id=p_request AND member_id=p_owner AND trainer_id=p_trainer AND question=clean AND state IN ('pending','fulfilled')) THEN RETURN p_request; END IF;
  RAISE EXCEPTION 'Request identifier already used';
 END IF;
 SELECT * INTO entitlement FROM tryumph_internal.current_membership_coaching_receipt(p_owner,p_trainer);
 IF NOT FOUND THEN RAISE EXCEPTION 'No active paid coaching benefit'; END IF;
 PERFORM 1 FROM public.creator_receipts WHERE id=entitlement.receipt_id FOR SHARE;
 IF NOT tryumph_internal.membership_coaching_receipt_valid(entitlement.receipt_id,p_owner,p_trainer)
 OR tryumph_internal.membership_coaching_used(entitlement.receipt_id)>=entitlement.allowance THEN RAISE EXCEPTION 'No remaining coaching check-ins in this paid period'; END IF;
 IF (SELECT count(*) FROM public.membership_coaching_requests WHERE member_id=p_owner AND created_at>now()-interval '1 day')>=20 THEN RAISE EXCEPTION 'Daily coaching request limit reached'; END IF;
 INSERT INTO public.membership_coaching_requests(id,member_id,trainer_id,receipt_id,question) VALUES(p_request,p_owner,p_trainer,entitlement.receipt_id,clean);
 IF NOT EXISTS(SELECT 1 FROM public.message_controls WHERE user_id=p_trainer AND other_id=p_owner AND muted) THEN
  PERFORM public.creator_notify(p_trainer,'membership-coaching:'||p_request,'A member requested an included written coaching check-in.','/studio');
 END IF;
 RETURN p_request;
END;
$$;

CREATE FUNCTION public.withdraw_membership_coaching(p_owner uuid,p_request uuid)
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
BEGIN
 IF p_owner IS NULL OR p_owner IS DISTINCT FROM auth.uid() THEN RAISE EXCEPTION 'Expected member account required' USING ERRCODE='42501'; END IF;
 UPDATE public.membership_coaching_requests SET state='withdrawn',question=NULL WHERE id=p_request AND member_id=p_owner AND state='pending';
 IF NOT FOUND AND NOT EXISTS(SELECT 1 FROM public.membership_coaching_requests WHERE id=p_request AND member_id=p_owner AND state='withdrawn') THEN RAISE EXCEPTION 'Pending own check-in required'; END IF;
END;
$$;
CREATE FUNCTION public.fulfill_membership_coaching(p_owner uuid,p_request uuid,p_body text)
RETURNS uuid LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
DECLARE req public.membership_coaching_requests%ROWTYPE; clean text:=btrim(p_body);
BEGIN
 IF p_owner IS NULL OR p_owner IS DISTINCT FROM auth.uid() OR clean IS NULL OR length(clean) NOT BETWEEN 1 AND 1200 THEN RAISE EXCEPTION 'Expected trainer and valid feedback required' USING ERRCODE='42501'; END IF;
 SELECT * INTO req FROM public.membership_coaching_requests WHERE id=p_request AND trainer_id=p_owner;
 IF NOT FOUND OR NOT coalesce(tryumph_internal.membership_coaching_pair_allowed(req.member_id,p_owner),false) THEN RAISE EXCEPTION 'Coaching request unavailable'; END IF;
 PERFORM 1 FROM public.coaching_relationships WHERE member_id=req.member_id AND trainer_id=p_owner AND state='active' FOR SHARE;
 IF NOT FOUND THEN RAISE EXCEPTION 'Coaching relationship unavailable'; END IF;
 PERFORM 1 FROM public.creator_receipts WHERE id=req.receipt_id FOR SHARE;
 IF NOT tryumph_internal.membership_coaching_receipt_valid(req.receipt_id,req.member_id,p_owner) THEN RAISE EXCEPTION 'Paid coaching benefit unavailable'; END IF;
 SELECT * INTO req FROM public.membership_coaching_requests WHERE id=p_request AND trainer_id=p_owner FOR UPDATE;
 IF req.state='fulfilled' THEN
  IF EXISTS(SELECT 1 FROM public.coaching_feedback WHERE id=p_request AND trainer_id=p_owner AND member_id=req.member_id AND kind='feedback' AND body=clean) THEN RETURN p_request; END IF;
  RAISE EXCEPTION 'Check-in already fulfilled';
 END IF;
 IF req.state IS DISTINCT FROM 'pending' THEN RAISE EXCEPTION 'Pending check-in required'; END IF;
 PERFORM tryumph_internal.send_coaching_feedback(p_request,req.member_id,'feedback',clean,NULL);
 UPDATE public.membership_coaching_requests SET state='fulfilled',fulfilled_at=now() WHERE id=p_request;
 RETURN p_request;
END;
$$;

CREATE FUNCTION public.list_membership_coaching(p_owner uuid,p_page integer)
RETURNS TABLE(id uuid,other_name text,question text,state text,created_at timestamptz,fulfilled_at timestamptz)
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path='' AS $$
BEGIN
 IF p_owner IS NULL OR p_owner IS DISTINCT FROM auth.uid() OR p_page IS NULL OR p_page NOT BETWEEN 0 AND 1000 THEN RAISE EXCEPTION 'Expected account and valid page required' USING ERRCODE='42501'; END IF;
 RETURN QUERY
 SELECT q.id,p.name,q.question,q.state,q.created_at,q.fulfilled_at
 FROM public.membership_coaching_requests q JOIN public.profiles p ON p.id=CASE WHEN q.member_id=p_owner THEN q.trainer_id ELSE q.member_id END
 WHERE q.member_id=p_owner OR (q.trainer_id=p_owner AND q.state='pending'
 AND tryumph_internal.membership_coaching_pair_allowed(q.member_id,q.trainer_id)
 AND tryumph_internal.membership_coaching_receipt_valid(q.receipt_id,q.member_id,q.trainer_id)
 AND EXISTS(SELECT 1 FROM public.coaching_relationships c WHERE c.member_id=q.member_id AND c.trainer_id=q.trainer_id AND c.state='active'))
 ORDER BY q.created_at DESC,q.id DESC LIMIT 26 OFFSET p_page*25;
END;
$$;

-- Ended relationships or a block permanently withdraw outstanding questions;
-- unblocking never silently restores a prior private request.
CREATE FUNCTION tryumph_internal.withdraw_unshared_membership_coaching()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
BEGIN
 IF TG_TABLE_NAME='message_controls' THEN
  IF NEW.blocked THEN
   UPDATE public.membership_coaching_requests SET state='withdrawn',question=NULL WHERE state='pending'
    AND ((member_id=NEW.user_id AND trainer_id=NEW.other_id) OR (member_id=NEW.other_id AND trainer_id=NEW.user_id));
  END IF;
 ELSE
  IF NEW.state='ended' THEN UPDATE public.membership_coaching_requests SET state='withdrawn',question=NULL
   WHERE state='pending' AND member_id=NEW.member_id AND trainer_id=NEW.trainer_id; END IF;
 END IF;
 RETURN NULL;
END;
$$;
CREATE TRIGGER withdraw_blocked_membership_coaching AFTER INSERT OR UPDATE OF blocked ON public.message_controls
 FOR EACH ROW EXECUTE FUNCTION tryumph_internal.withdraw_unshared_membership_coaching();
CREATE TRIGGER withdraw_ended_membership_coaching AFTER UPDATE OF state ON public.coaching_relationships
 FOR EACH ROW EXECUTE FUNCTION tryumph_internal.withdraw_unshared_membership_coaching();
REVOKE ALL ON FUNCTION tryumph_internal.membership_coaching_pair_allowed(uuid,uuid),tryumph_internal.membership_coaching_receipt_valid(uuid,uuid,uuid),tryumph_internal.current_membership_coaching_receipt(uuid,uuid),tryumph_internal.membership_coaching_used(uuid),tryumph_internal.withdraw_unshared_membership_coaching(),public.my_membership_coaching_status(uuid,uuid),public.request_membership_coaching(uuid,uuid,uuid,text),public.withdraw_membership_coaching(uuid,uuid),public.fulfill_membership_coaching(uuid,uuid,text),public.list_membership_coaching(uuid,integer) FROM PUBLIC,anon,authenticated,service_role;
GRANT EXECUTE ON FUNCTION public.my_membership_coaching_status(uuid,uuid),public.request_membership_coaching(uuid,uuid,uuid,text),public.withdraw_membership_coaching(uuid,uuid),public.fulfill_membership_coaching(uuid,uuid,text),public.list_membership_coaching(uuid,integer) TO authenticated;
COMMIT;
