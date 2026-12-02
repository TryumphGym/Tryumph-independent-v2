BEGIN;

-- One immutable price revision per published tier version. Existing versions retain their terms.
ALTER TABLE public.creator_prices
 ADD COLUMN tier_no smallint CHECK (tier_no BETWEEN 1 AND 3),
 ADD COLUMN tier_title text,
 ADD COLUMN tier_description text,
 ADD COLUMN tier_benefits jsonb,
 ADD COLUMN tier_commission_bps integer,
 ADD CONSTRAINT creator_price_tier_snapshot CHECK (
   (tier_no IS NULL AND tier_title IS NULL AND tier_description IS NULL AND tier_benefits IS NULL AND tier_commission_bps IS NULL)
   OR (tier_no IS NOT NULL AND tier_title IS NOT NULL AND tier_description IS NOT NULL AND tier_benefits IS NOT NULL
       AND tier_commission_bps IS NOT NULL AND tier_commission_bps IN (1000, 2000))
 );
ALTER TABLE public.creator_orders DROP CONSTRAINT creator_orders_commission_bps_check,
 ADD CONSTRAINT creator_orders_commission_bps_check CHECK (commission_bps IN (1000, 2000));
ALTER TABLE public.creator_receipts DROP CONSTRAINT creator_receipts_commission_bps_check,
 ADD CONSTRAINT creator_receipts_commission_bps_check CHECK (commission_bps IN (1000, 2000));

CREATE TABLE public.creator_published_tiers (
 trainer_id uuid NOT NULL,
 tier_no smallint NOT NULL CHECK (tier_no BETWEEN 1 AND 3),
 revision integer NOT NULL,
 PRIMARY KEY (trainer_id, tier_no),
 FOREIGN KEY (trainer_id, revision) REFERENCES public.creator_prices(trainer_id, revision)
);
ALTER TABLE public.creator_published_tiers ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.creator_published_tiers FROM PUBLIC, anon, authenticated;
GRANT ALL ON public.creator_published_tiers TO service_role;

CREATE FUNCTION public.creator_tier_price_allowed(p_price integer, p_benefits jsonb)
RETURNS boolean LANGUAGE sql STABLE SET search_path = public, pg_temp AS $$
 SELECT EXISTS (
   SELECT 1 FROM creator_commerce c CROSS JOIN creator_tier_policy p
   WHERE c.singleton AND p.singleton AND p_price <= c.max_price_cents
     AND p_price >= greatest(c.min_price_cents, CASE (p_benefits->>'liveClassesPerMonth')::integer
       WHEN 4 THEN p.four_class_min_cents WHEN 8 THEN p.eight_class_min_cents
       WHEN -1 THEN p.unlimited_min_cents ELSE 50 END)
 );
$$;

CREATE FUNCTION public.publish_creator_tier(p_tier smallint, p_publish boolean)
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_temp AS $$
DECLARE d creator_tier_drafts%ROWTYPE; next_revision integer; owner_id uuid := auth.uid();
BEGIN
 IF owner_id IS NULL OR p_tier IS NULL OR p_tier NOT BETWEEN 1 AND 3 OR p_publish IS NULL THEN
   RAISE EXCEPTION 'Invalid tier publication';
 END IF;
 PERFORM pg_advisory_xact_lock(hashtext('creator-tiers:' || owner_id));
 IF NOT p_publish THEN
   DELETE FROM creator_published_tiers WHERE trainer_id=owner_id AND tier_no=p_tier;
   RETURN;
 END IF;
 IF NOT creator_can_sell(owner_id) OR NOT EXISTS (SELECT 1 FROM creator_commerce WHERE singleton AND enabled) THEN
   RAISE EXCEPTION 'Membership sales or trainer eligibility unavailable';
 END IF;
 SELECT * INTO d FROM creator_tier_drafts WHERE trainer_id=owner_id AND tier_no=p_tier;
 IF NOT FOUND OR NOT creator_tier_price_allowed(d.price_cents,d.benefits) THEN
   RAISE EXCEPTION 'Save a tier with a price within current policy limits';
 END IF;
 -- Keep the anchor available for moderation and legacy contracts, including trainers with no legacy offer.
 INSERT INTO creator_offers(trainer_id,title,price_cents,enabled)
 SELECT owner_id,d.title,d.price_cents,false
 WHERE NOT EXISTS (SELECT 1 FROM creator_offers WHERE trainer_id=owner_id)
 ON CONFLICT DO NOTHING;
 PERFORM 1 FROM creator_offers WHERE trainer_id=owner_id AND NOT blocked FOR UPDATE;
 IF NOT FOUND THEN RAISE EXCEPTION 'Membership offers are blocked'; END IF;

 -- Tier versions use negative revisions, so the legacy positive counter is unchanged.
 SELECT least(coalesce(min(revision),0),0)-1 INTO next_revision
 FROM creator_prices WHERE trainer_id=owner_id;
 IF d.benefits->>'programAccess'='all' AND d.benefits->'autoIncludeNewPrograms'='false'::jsonb THEN
   d.benefits := jsonb_set(d.benefits,'{selectedProgramIds}',(
     SELECT coalesce(jsonb_agg(id ORDER BY id),'[]'::jsonb) FROM trainer_programs WHERE trainer_id=owner_id
   ));
 END IF;
 IF EXISTS (
   SELECT 1 FROM creator_published_tiers t JOIN creator_prices p USING(trainer_id,revision)
   WHERE t.trainer_id=owner_id AND t.tier_no=p_tier AND p.price_cents=d.price_cents
     AND p.tier_title=d.title AND p.tier_description=d.description
     AND p.tier_benefits=d.benefits AND p.tier_commission_bps=d.commission_bps
 ) THEN RETURN; END IF;
 INSERT INTO creator_prices(trainer_id,revision,price_cents,tier_no,tier_title,tier_description,tier_benefits,tier_commission_bps)
 VALUES(owner_id,next_revision,d.price_cents,d.tier_no,d.title,d.description,d.benefits,d.commission_bps);
 INSERT INTO creator_published_tiers VALUES(owner_id,p_tier,next_revision)
 ON CONFLICT(trainer_id,tier_no) DO UPDATE SET revision=excluded.revision;
END $$;

CREATE FUNCTION public.creator_membership_tiers(p_trainer uuid)
RETURNS jsonb LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public, pg_temp AS $$
 SELECT coalesce(jsonb_agg(jsonb_build_object(
   'tierNo',p.tier_no,'revision',p.revision,'title',p.tier_title,'description',p.tier_description,
   'priceCents',p.price_cents,'benefits',p.tier_benefits - 'selectedProgramIds'
 ) ORDER BY p.tier_no),'[]')
 FROM creator_published_tiers t JOIN creator_prices p USING(trainer_id,revision)
 JOIN creator_offers o USING(trainer_id)
 WHERE t.trainer_id=p_trainer AND (
   auth.uid()=p_trainer OR (NOT o.blocked AND creator_can_sell(p_trainer)
     AND EXISTS (SELECT 1 FROM creator_commerce WHERE singleton AND enabled)
     AND creator_tier_price_allowed(p.price_cents,p.tier_benefits))
 );
$$;

CREATE FUNCTION public.begin_creator_tier_order(p_user uuid,p_trainer uuid,p_tier smallint,p_revision integer)
RETURNS SETOF public.creator_orders LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_temp AS $$
DECLARE o creator_orders%ROWTYPE; p creator_prices%ROWTYPE; c creator_commerce%ROWTYPE;
BEGIN
 PERFORM pg_advisory_xact_lock(hashtext('creator-order:'||p_user||':'||p_trainer));
 IF p_user IS NULL OR p_user=p_trainer OR NOT account_can_act(p_user,false) OR NOT creator_can_sell(p_trainer)
   OR NOT EXISTS(SELECT 1 FROM creator_offers WHERE trainer_id=p_trainer AND NOT blocked) THEN
   RAISE EXCEPTION 'Monthly checkout disabled or trainer unavailable';
 END IF;
 SELECT * INTO c FROM creator_commerce WHERE singleton;
 IF NOT c.enabled THEN RAISE EXCEPTION 'Monthly checkout disabled'; END IF;
 SELECT * INTO o FROM creator_orders WHERE user_id=p_user AND trainer_id=p_trainer
 AND (state='pending' OR (state='confirmed' AND billing_status NOT IN ('canceled','incomplete_expired')))
 ORDER BY created_at DESC LIMIT 1 FOR UPDATE;
 IF FOUND THEN
   -- Let the server reconcile an expired, unpaid Stripe session before a tier switch.
   IF o.revision=p_revision AND NOT EXISTS (
     SELECT 1 FROM creator_prices v WHERE v.trainer_id=p_trainer AND v.revision=o.revision AND v.tier_no=p_tier
   ) THEN RAISE EXCEPTION 'Membership tier or price changed. Refresh before subscribing.'; END IF;
   RETURN NEXT o;
   RETURN;
 END IF;
 SELECT v.* INTO p FROM creator_published_tiers t JOIN creator_prices v USING(trainer_id,revision)
 WHERE t.trainer_id=p_trainer AND t.tier_no=p_tier AND t.revision=p_revision FOR SHARE OF t;
 IF NOT FOUND OR NOT creator_tier_price_allowed(p.price_cents,p.tier_benefits) THEN
   RAISE EXCEPTION 'Membership tier or price changed. Refresh before subscribing.';
 END IF;
 IF creator_has_access(p_user,p_trainer) THEN RAISE EXCEPTION 'Already subscribed through a paid period'; END IF;
 INSERT INTO creator_orders(user_id,trainer_id,revision,price_cents,commission_bps,terms_version,destination)
 SELECT p_user,p_trainer,p.revision,p.price_cents,p.tier_commission_bps,c.terms_version,stripe_account_id
 FROM trainer_accounts WHERE user_id=p_trainer AND payouts_enabled
 RETURNING * INTO o;
 IF FOUND THEN RETURN NEXT o; END IF;
END $$;

-- Republishing changes new checkouts only. Unpublishing stops new sales and renewals.
CREATE FUNCTION public.creator_order_offer_active(p_trainer uuid,p_revision integer)
RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public, pg_temp AS $$
 SELECT EXISTS (
   SELECT 1 FROM creator_offers o JOIN creator_prices p USING(trainer_id)
   WHERE o.trainer_id=p_trainer AND p.revision=p_revision AND NOT o.blocked
   AND (CASE WHEN p.tier_no IS NULL THEN o.enabled ELSE EXISTS (
     SELECT 1 FROM creator_published_tiers t WHERE t.trainer_id=p_trainer AND t.tier_no=p.tier_no
   ) END)
 );
$$;

REVOKE ALL ON FUNCTION public.creator_tier_price_allowed(integer,jsonb),public.publish_creator_tier(smallint,boolean),
 public.creator_membership_tiers(uuid),public.begin_creator_tier_order(uuid,uuid,smallint,integer),
 public.creator_order_offer_active(uuid,integer) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.publish_creator_tier(smallint,boolean) TO authenticated;
GRANT EXECUTE ON FUNCTION public.creator_membership_tiers(uuid) TO anon,authenticated;
GRANT EXECUTE ON FUNCTION public.begin_creator_tier_order(uuid,uuid,smallint,integer),
 public.creator_order_offer_active(uuid,integer) TO service_role;

CREATE OR REPLACE FUNCTION public.record_creator_invoice(p_order uuid,p_invoice text,p_intent text,p_gross integer,p_fee integer,p_refunded integer,p_start timestamptz,p_end timestamptz,p_paid timestamptz) RETURNS uuid LANGUAGE plpgsql SECURITY DEFINER SET search_path=public,pg_temp AS $$
DECLARE o creator_orders%ROWTYPE;r creator_receipts%ROWTYPE;eligible boolean;
BEGIN
 SELECT * INTO o FROM creator_orders WHERE id=p_order FOR UPDATE;
 IF o.subscription_id IS NULL OR o.price_cents<>p_gross OR p_fee NOT BETWEEN 0 AND p_gross OR p_refunded NOT BETWEEN 0 AND p_gross OR p_start>p_paid+interval '5 minutes' OR p_paid>clock_timestamp()+interval '5 minutes' THEN RAISE EXCEPTION 'Invalid confirmed recurring payment'; END IF;
 SELECT * INTO r FROM creator_receipts WHERE invoice_id=p_invoice FOR UPDATE;
 IF FOUND THEN
  IF r.order_id<>p_order OR r.intent_id<>p_intent OR r.price_cents<>p_gross OR r.fee_cents<>p_fee OR r.period_start<>p_start OR r.period_end<>p_end THEN RAISE EXCEPTION 'Invoice replay mismatch'; END IF;
  UPDATE creator_receipts SET refunded_cents=greatest(refunded_cents,p_refunded),payout_dirty=true WHERE id=r.id;RETURN r.id;
 END IF;
 eligible=creator_can_sell(o.trainer_id) AND creator_order_offer_active(o.trainer_id,o.revision) AND NOT o.renewal_stop_requested;
 INSERT INTO creator_receipts(order_id,invoice_id,intent_id,user_id,trainer_id,destination,price_cents,fee_cents,commission_bps,refunded_cents,fulfillable,refund_pending,period_start,period_end,paid_at) VALUES(o.id,p_invoice,p_intent,o.user_id,o.trainer_id,o.destination,p_gross,p_fee,o.commission_bps,p_refunded,eligible,NOT eligible,p_start,p_end,p_paid) RETURNING * INTO r;
 IF NOT eligible THEN INSERT INTO creator_refund_jobs(receipt_id,reason) VALUES(r.id,'Trainer ineligible or renewal stopped at settlement'); END IF;
 INSERT INTO trybe_memberships(user_id,trybe_id) VALUES(o.user_id,'coach-'||o.trainer_id::text) ON CONFLICT DO NOTHING;RETURN r.id;
END $$;

-- An allowance is shared across included live types for each member and trainer.
-- Class start determines its calendar month in America/Chicago. Unused room holds expire.
ALTER TABLE public.subscriber_live_access
 ADD COLUMN allowance_month date,
 ADD COLUMN trainer_id uuid REFERENCES public.profiles(id),
 ADD COLUMN hold_until timestamptz;
CREATE INDEX subscriber_live_allowance ON public.subscriber_live_access(user_id,trainer_id,allowance_month);

CREATE FUNCTION public.creator_live_entitlement(p_user uuid,p_session uuid)
RETURNS TABLE(deadline timestamptz,allowance integer)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public, pg_temp AS $$
 SELECT least(r.period_end,s.starts_at+(s.minutes+15)*interval '1 minute'),
        CASE WHEN p.tier_no IS NULL OR p.tier_benefits->>'liveClassesPerMonth'='-1' THEN 31
             ELSE (p.tier_benefits->>'liveClassesPerMonth')::integer END
 FROM live_sessions s JOIN creator_receipts r ON r.trainer_id=s.trainer_id AND r.user_id=p_user
 JOIN creator_orders o ON o.id=r.order_id
 JOIN creator_prices p ON p.trainer_id=o.trainer_id AND p.revision=o.revision
 WHERE s.id=p_session AND s.status IN ('scheduled','live') AND s.trainer_id<>p_user
 AND trainer_is_eligible(s.trainer_id,true) AND creator_has_access(p_user,s.trainer_id)
 AND NOT EXISTS (SELECT 1 FROM live_room_access a WHERE a.session_id=s.id AND a.user_id=p_user AND a.status='paid')
 AND r.fulfillable AND NOT r.refund_pending AND r.refunded_cents=0
 AND r.period_start<=now() AND r.period_end>now()
 AND (p.tier_no IS NULL OR (
   p.tier_benefits->>'liveClassesPerMonth' IN ('4','8','-1')
   AND p.tier_benefits->(CASE WHEN s.session_type='subscriber' THEN 'memberOnlyLives' ELSE 'scheduledLives' END)='true'::jsonb
 ))
 AND NOT EXISTS (SELECT 1 FROM creator_disputes d WHERE d.order_id=r.id AND d.status IN ('open','lost'))
 ORDER BY r.period_end DESC, r.id LIMIT 1;
$$;

CREATE FUNCTION public.creator_live_slots_used(p_user uuid,p_trainer uuid,p_month date,p_except uuid)
RETURNS integer LANGUAGE sql STABLE SET search_path = public, pg_temp AS $$
 SELECT (
   (SELECT count(*) FROM subscriber_live_access a
    WHERE a.user_id=p_user AND a.trainer_id=p_trainer AND a.allowance_month=p_month
      AND a.session_id<>p_except AND (a.attended_at IS NOT NULL OR a.hold_until>now()))
   +
   (SELECT count(*) FROM subscriber_live_access a JOIN live_sessions s ON s.id=a.session_id
    WHERE a.user_id=p_user AND a.allowance_month IS NULL AND a.attended_at IS NOT NULL
      AND s.trainer_id=p_trainer AND a.session_id<>p_except
      AND date_trunc('month',s.starts_at AT TIME ZONE 'America/Chicago')::date=p_month)
 )::integer;
$$;

CREATE OR REPLACE FUNCTION public.live_subscription_deadline(p_user uuid,p_session uuid)
RETURNS timestamptz LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public, pg_temp AS $$
 SELECT e.deadline FROM live_sessions s CROSS JOIN LATERAL creator_live_entitlement(p_user,s.id) e
 WHERE s.id=p_session AND (
   EXISTS (SELECT 1 FROM subscriber_live_access a WHERE a.user_id=p_user AND a.session_id=p_session
              AND (a.attended_at IS NOT NULL OR a.hold_until>now()))
   OR creator_live_slots_used(p_user,s.trainer_id,date_trunc('month',s.starts_at AT TIME ZONE 'America/Chicago')::date,s.id)<e.allowance
 );
$$;

CREATE FUNCTION public.admit_creator_live(p_user uuid,p_session uuid)
RETURNS timestamptz LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_temp AS $$
DECLARE s live_sessions%ROWTYPE; deadline timestamptz; month_key date;
BEGIN
 SELECT * INTO s FROM live_sessions WHERE id=p_session FOR SHARE;
 IF NOT FOUND OR now()<s.starts_at-interval '10 minutes'
   OR now()>=s.starts_at+(s.minutes+15)*interval '1 minute' THEN RETURN NULL; END IF;
 -- One lock for all rooms and all tier revisions of this trainer/member pair.
 PERFORM pg_advisory_xact_lock(hashtext('creator-live:'||p_user||':'||s.trainer_id));
 deadline := live_subscription_deadline(p_user,p_session);
 IF deadline IS NULL OR deadline<=now() THEN RETURN NULL; END IF;
 month_key := date_trunc('month',s.starts_at AT TIME ZONE 'America/Chicago')::date;
 INSERT INTO subscriber_live_access(session_id,user_id,trainer_id,allowance_month,hold_until)
 VALUES(p_session,p_user,s.trainer_id,month_key,deadline)
 ON CONFLICT(session_id,user_id) DO UPDATE SET
   trainer_id=excluded.trainer_id, allowance_month=excluded.allowance_month, hold_until=excluded.hold_until
 WHERE subscriber_live_access.attended_at IS NULL;
 RETURN deadline;
END $$;

CREATE OR REPLACE FUNCTION public.consume_attended_live_token(p_user_id uuid,p_session_id uuid)
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_temp AS $$
DECLARE s live_sessions%ROWTYPE; payment text;
BEGIN
 SELECT * INTO s FROM live_sessions WHERE id=p_session_id FOR UPDATE;
 IF s.starts_at+s.minutes*interval '1 minute'>now()
    AND admit_creator_live(p_user_id,p_session_id)>now() THEN
   UPDATE subscriber_live_access SET attended_at=coalesce(attended_at,now())
   WHERE session_id=p_session_id AND user_id=p_user_id;
   FOR payment IN SELECT checkout_id FROM live_payment_links
     WHERE user_id=p_user_id AND session_id=p_session_id
   LOOP PERFORM reconcile_included_live_payment(payment); END LOOP;
   RETURN;
 END IF;
 IF s.session_type='subscriber' OR EXISTS(
   SELECT 1 FROM subscriber_live_access WHERE session_id=p_session_id AND user_id=p_user_id AND paid_rebooked_at IS NULL
 ) THEN RAISE EXCEPTION 'Included membership access unavailable; rebook before paid attendance'; END IF;
 PERFORM consume_attended_live_token_v53(p_user_id,p_session_id);
END $$;

REVOKE ALL ON FUNCTION public.creator_live_entitlement(uuid,uuid),public.creator_live_slots_used(uuid,uuid,date,uuid),
 public.admit_creator_live(uuid,uuid) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.admit_creator_live(uuid,uuid) TO service_role;

-- Gate every protected entitlement against the paid version, retaining legacy benefits.
CREATE FUNCTION public.creator_membership_benefit_deadline(p_user uuid,p_trainer uuid,p_benefit text,p_program uuid DEFAULT NULL)
RETURNS timestamptz LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public, pg_temp AS $$
 SELECT max(r.period_end)
 FROM creator_receipts r JOIN creator_orders o ON o.id=r.order_id
 JOIN creator_prices p ON p.trainer_id=o.trainer_id AND p.revision=o.revision
 WHERE r.user_id=p_user AND r.trainer_id=p_trainer AND r.fulfillable AND NOT r.refund_pending
   AND r.refunded_cents=0 AND r.period_start<=now() AND r.period_end>now()
   AND creator_has_access(p_user,p_trainer)
   AND NOT EXISTS (SELECT 1 FROM creator_disputes d WHERE d.order_id=r.id AND d.status IN ('open','lost'))
   AND (p.tier_no IS NULL OR CASE WHEN p_benefit='program' THEN
     p.tier_benefits->'selectedProgramIds' ? p_program::text
     OR (p.tier_benefits->>'programAccess'='all' AND p.tier_benefits->'autoIncludeNewPrograms'='true'::jsonb)
     ELSE p.tier_benefits->p_benefit='true'::jsonb END);
$$;
CREATE FUNCTION public.creator_membership_benefit(p_user uuid,p_trainer uuid,p_benefit text,p_program uuid DEFAULT NULL)
RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public, pg_temp AS $$
 SELECT creator_membership_benefit_deadline(p_user,p_trainer,p_benefit,p_program) IS NOT NULL;
$$;
REVOKE ALL ON FUNCTION public.creator_membership_benefit(uuid,uuid,text,uuid),
 public.creator_membership_benefit_deadline(uuid,uuid,text,uuid) FROM PUBLIC,anon,authenticated;

CREATE OR REPLACE FUNCTION public.creator_can_read_post(p_user uuid,p_post uuid) RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path=public,pg_temp AS $$
 SELECT EXISTS(SELECT 1 FROM posts p WHERE p.id=p_post AND (p.author_id=p_user OR has_role(p_user,'admin') OR (NOT p.is_hidden AND post_photos_ready(p.id) AND (CASE WHEN p.audience='subscribers' THEN creator_membership_benefit(p_user,p.author_id,'trybePosts') ELSE p.visibility='public' OR EXISTS(SELECT 1 FROM trybe_memberships WHERE user_id=p_user AND trybe_id=p.trybe) END))))
$$;

CREATE OR REPLACE FUNCTION public.creator_workouts(p_trainer uuid) RETURNS jsonb LANGUAGE sql STABLE SECURITY DEFINER SET search_path=public,pg_temp AS $$
 SELECT coalesce(jsonb_agg(jsonb_build_object('id',v.id,'title',v.title,'minutes',v.minutes,'category',v.category,'level',v.level,'equipment',v.equipment,'audience',a.audience,'publicAt',a.public_at,'isPublic',creator_video_public(v.id)) ORDER BY v.created_at DESC),'[]') FROM creator_video_access a JOIN trainer_videos v ON v.id=a.video_id WHERE a.trainer_id=p_trainer AND v.review_status='approved' AND (creator_video_public(v.id) OR creator_membership_benefit(auth.uid(),p_trainer,CASE WHEN a.audience='early' THEN 'earlyAccess' ELSE 'memberVideos' END) OR auth.uid()=p_trainer OR has_role(auth.uid(),'admin'))
$$;

CREATE OR REPLACE FUNCTION public.creator_video_token(p_user uuid,p_video uuid) RETURNS TABLE(path text,deadline timestamptz,is_public boolean) LANGUAGE plpgsql SECURITY DEFINER SET search_path=public,pg_temp AS $$
DECLARE t uuid;public_access boolean;
BEGIN
 SELECT a.trainer_id INTO t FROM creator_video_access a JOIN trainer_videos v ON v.id=a.video_id WHERE a.video_id=p_video AND v.review_status='approved';public_access=creator_video_public(p_video);
 IF t IS NULL OR NOT (public_access OR EXISTS(SELECT 1 FROM creator_video_access a WHERE a.video_id=p_video AND creator_membership_benefit(p_user,t,CASE WHEN a.audience='early' THEN 'earlyAccess' ELSE 'memberVideos' END)) OR p_user=t OR has_role(p_user,'admin')) THEN RAISE EXCEPTION 'Subscriber video access denied'; END IF;
 IF public_access THEN INSERT INTO creator_release_events(video_id,public_at) SELECT video_id,coalesce(public_at,updated_at) FROM creator_video_access WHERE video_id=p_video AND audience IN ('early','public') ON CONFLICT DO NOTHING;END IF;
 RETURN QUERY SELECT v.path,CASE WHEN public_access OR p_user=t OR has_role(p_user,'admin') THEN NULL
   ELSE creator_membership_benefit_deadline(p_user,t,CASE WHEN a.audience='early' THEN 'earlyAccess' ELSE 'memberVideos' END)
   END,public_access FROM trainer_videos v JOIN creator_video_access a ON a.video_id=v.id WHERE v.id=p_video;
END $$;

CREATE OR REPLACE FUNCTION public.creator_program_access(p_user uuid,p_edition uuid) RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path=public,pg_temp AS $$ SELECT (p_user=auth.uid() OR current_setting('role',true) NOT IN ('anon','authenticated')) AND p_user IS NOT NULL AND (has_role(p_user,'admin') OR EXISTS(SELECT 1 FROM program_editions e JOIN trainer_programs p ON p.id=e.program_id WHERE e.id=p_edition AND (p.trainer_id=p_user OR (NOT p.blocked AND e.review_status='approved' AND account_can_act(p_user,false) AND (EXISTS(SELECT 1 FROM program_enrollments n WHERE n.edition_id=e.id AND n.user_id=p_user AND n.state='active' AND (n.expires_at IS NULL OR n.expires_at>now())) OR (EXISTS(SELECT 1 FROM program_subscription_enrollments n WHERE n.edition_id=e.id AND n.user_id=p_user) AND (e.document->>'mode'='members' OR (e.document->>'mode'='native' AND e.document->'subscription_access'='true'::jsonb)) AND creator_membership_benefit(p_user,p.trainer_id,'program',p.id))))))) $$;

CREATE OR REPLACE FUNCTION public.creator_program_deadline(p_user uuid,p_edition uuid)
RETURNS timestamptz LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public, pg_temp AS $$
 SELECT CASE WHEN has_role(p_user,'admin') OR p.trainer_id=p_user OR EXISTS(
   SELECT 1 FROM program_enrollments n WHERE n.edition_id=e.id AND n.user_id=p_user AND n.state='active' AND n.expires_at IS NULL
 ) THEN NULL ELSE greatest(
   (SELECT max(n.expires_at) FROM program_enrollments n WHERE n.edition_id=e.id AND n.user_id=p_user AND n.state='active'),
   CASE WHEN EXISTS (SELECT 1 FROM program_subscription_enrollments n WHERE n.edition_id=e.id AND n.user_id=p_user)
     THEN creator_membership_benefit_deadline(p_user,p.trainer_id,'program',p.id) END
 ) END FROM program_editions e JOIN trainer_programs p ON p.id=e.program_id
 WHERE e.id=p_edition AND creator_program_access(p_user,p_edition);
$$;

CREATE OR REPLACE FUNCTION public.enroll_fitness_program(p_id uuid) RETURNS uuid LANGUAGE plpgsql SECURITY DEFINER SET search_path=public,pg_temp AS $$ DECLARE e program_editions%ROWTYPE;t uuid;BEGIN SELECT edition.* INTO e FROM program_editions edition JOIN trainer_programs p ON p.current_edition=edition.id WHERE p.id=p_id AND p.published AND NOT p.blocked AND edition.review_status='approved';SELECT trainer_id INTO t FROM trainer_programs WHERE id=p_id;IF e.document->>'mode'='members' OR (e.document->>'mode'='native' AND e.document->'subscription_access'='true'::jsonb AND creator_membership_benefit(auth.uid(),t,'program',p_id)) THEN IF NOT creator_membership_benefit(auth.uid(),t,'program',p_id) OR NOT trainer_is_eligible(t,false) OR EXISTS(SELECT 1 FROM program_edition_videos x JOIN trainer_videos v ON v.id=x.video_id WHERE x.edition_id=e.id AND v.review_status<>'approved') OR EXISTS(SELECT 1 FROM program_edition_assets x JOIN program_assets a ON a.id=x.asset_id WHERE x.edition_id=e.id AND a.review_status<>'approved') THEN RAISE EXCEPTION 'Active subscription and approved content required';END IF;INSERT INTO program_subscription_enrollments(user_id,edition_id,program_id) VALUES(auth.uid(),e.id,p_id) ON CONFLICT DO NOTHING;RETURN e.id;END IF;RETURN enroll_fitness_program_v58(p_id);END $$;

CREATE OR REPLACE FUNCTION public.program_subscription_benefit(p_id uuid) RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path=public,pg_temp AS $$ SELECT EXISTS(SELECT 1 FROM trainer_programs p JOIN program_editions e ON e.id=p.current_edition WHERE p.id=p_id AND p.published AND NOT p.blocked AND e.review_status='approved' AND (e.document->>'mode'='members' OR (e.document->>'mode'='native' AND e.document->'subscription_access'='true'::jsonb)) AND creator_membership_benefit(auth.uid(),p.trainer_id,'program',p.id)) $$;

CREATE OR REPLACE FUNCTION public.guard_subscriber_program_purchase() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path=public,pg_temp AS $$ BEGIN IF EXISTS(SELECT 1 FROM program_editions e WHERE e.id=NEW.edition_id AND e.document->'subscription_access'='true'::jsonb) AND creator_membership_benefit(NEW.user_id,NEW.trainer_id,'program',NEW.program_id) THEN RAISE EXCEPTION 'Included with your subscription; enroll without a new purchase';END IF;RETURN NEW;END $$;

CREATE FUNCTION public.creator_subscriber_post_access(p_trainer uuid)
RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public, pg_temp AS $$
 SELECT creator_membership_benefit(auth.uid(),p_trainer,'trybePosts');
$$;
REVOKE ALL ON FUNCTION public.creator_subscriber_post_access(uuid) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.creator_subscriber_post_access(uuid) TO anon,authenticated;
DROP POLICY creator_post_access_guard ON public.posts;
CREATE POLICY creator_post_access_guard ON public.posts AS RESTRICTIVE FOR SELECT TO anon,authenticated
 USING(audience<>'subscribers' OR author_id=auth.uid() OR public.has_role(auth.uid(),'admin') OR public.creator_subscriber_post_access(author_id));

CREATE OR REPLACE FUNCTION public.reconcile_included_live_payment(p_checkout text) RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path=public,pg_temp AS $$ DECLARE link live_payment_links%ROWTYPE;s live_sessions%ROWTYPE;lot wallet_token_lots%ROWTYPE;BEGIN
 SELECT * INTO link FROM live_payment_links WHERE checkout_id=p_checkout;IF NOT FOUND THEN RETURN;END IF;
 PERFORM 1 FROM profiles WHERE id=link.user_id FOR UPDATE;
 SELECT * INTO s FROM live_sessions WHERE id=link.session_id;
 IF NOT creator_has_access(link.user_id,s.trainer_id) OR NOT EXISTS(SELECT 1 FROM creator_receipts r WHERE r.user_id=link.user_id AND r.trainer_id=s.trainer_id AND r.fulfillable AND NOT r.refund_pending AND r.refunded_cents=0 AND r.period_start<=s.starts_at AND r.period_end>s.starts_at AND NOT EXISTS(SELECT 1 FROM creator_disputes d WHERE d.order_id=r.id AND d.status IN ('open','lost'))) THEN RETURN;END IF;
 -- Finite tier credits only replace an unused drop-in after verified attendance.
 IF NOT EXISTS (SELECT 1 FROM subscriber_live_access a WHERE a.user_id=link.user_id
      AND a.session_id=link.session_id AND a.attended_at IS NOT NULL)
    AND NOT EXISTS (SELECT 1 FROM creator_receipts r JOIN creator_orders o ON o.id=r.order_id
      JOIN creator_prices p ON p.trainer_id=o.trainer_id AND p.revision=o.revision
      WHERE r.user_id=link.user_id AND r.trainer_id=s.trainer_id AND p.tier_no IS NULL
        AND r.fulfillable AND NOT r.refund_pending AND r.refunded_cents=0
        AND r.period_start<=now() AND r.period_end>now()
        AND r.period_start<=s.starts_at AND r.period_end>s.starts_at
        AND creator_live_slots_used(link.user_id,s.trainer_id,date_trunc('month',s.starts_at AT TIME ZONE 'America/Chicago')::date,s.id)<31
        AND NOT EXISTS(SELECT 1 FROM creator_disputes d WHERE d.order_id=r.id AND d.status IN ('open','lost')))
 THEN RETURN; END IF;
 SELECT * INTO lot FROM wallet_token_lots WHERE id=p_checkout AND user_id=link.user_id AND purchased=1 AND gross_cents=500 FOR UPDATE;
 IF lot.id IS NULL THEN RETURN;END IF;
 -- Never refund an already consumed legitimate drop-in or an unrelated bulk wallet purchase.
 PERFORM 1 FROM wallet_token_units WHERE lot_id=lot.id AND unit_index=0 AND state='available' AND redemption_id IS NULL FOR UPDATE;IF NOT FOUND THEN RETURN;END IF;
 UPDATE wallet_token_units SET state='held' WHERE lot_id=lot.id AND unit_index=0;
 UPDATE wallet_token_lots SET frozen=true WHERE id=lot.id;PERFORM sync_wallet_balance(link.user_id);
 INSERT INTO refund_jobs(checkout_id,reason,target_cents) VALUES(p_checkout,'subscription_included_live',500) ON CONFLICT(checkout_id) DO UPDATE SET target_cents=500,completed_at=CASE WHEN coalesce(refund_jobs.target_cents,500)<500 THEN NULL ELSE refund_jobs.completed_at END;
 PERFORM notify_account(link.user_id,'included-live-refund:'||p_checkout,'session','Your subscription includes this class. The unused class top-up is held and a $5 refund is queued; it is not yet confirmed.','/account');
END $$;

CREATE OR REPLACE FUNCTION public.feedback_can_access(p_user uuid,p_video uuid) RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path=public,pg_temp AS $$
 SELECT EXISTS(SELECT 1 FROM trainer_videos v WHERE v.id=p_video AND v.review_status='approved' AND v.category !~* 'youth|homeschool|nutrition' AND (v.access_scope='public' OR creator_video_public(v.id) OR EXISTS(SELECT 1 FROM creator_video_access a WHERE a.video_id=v.id AND creator_membership_benefit(p_user,a.trainer_id,CASE WHEN a.audience='early' THEN 'earlyAccess' ELSE 'memberVideos' END)) OR EXISTS(SELECT 1 FROM program_subscription_enrollments n JOIN program_edition_videos x ON x.edition_id=n.edition_id WHERE n.user_id=p_user AND x.video_id=v.id AND creator_program_access(p_user,n.edition_id)) OR EXISTS(SELECT 1 FROM program_edition_videos x JOIN program_editions e ON e.id=x.edition_id JOIN trainer_programs p ON p.id=e.program_id JOIN program_enrollments n ON n.edition_id=e.id WHERE x.video_id=v.id AND n.user_id=p_user AND n.state='active' AND (n.expires_at IS NULL OR n.expires_at>now()) AND e.review_status='approved' AND NOT p.blocked AND account_can_act(p_user,false))))
$$;
COMMIT;
