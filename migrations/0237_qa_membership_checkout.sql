BEGIN;

CREATE TABLE public.qa_membership_fixtures (
 id uuid PRIMARY KEY,
 buyer uuid NOT NULL REFERENCES auth.users(id),
 trainer uuid NOT NULL REFERENCES auth.users(id),
 tier smallint NOT NULL CHECK (tier BETWEEN 1 AND 3),
 revision integer NOT NULL,
 destination text NOT NULL CHECK (destination ~ '^acct_[A-Za-z0-9]+$'),
 customer text NOT NULL CHECK (customer ~ '^cus_[A-Za-z0-9]+$'),
 opens_at timestamptz NOT NULL,
 closes_at timestamptz NOT NULL,
 CHECK (buyer<>trainer AND isfinite(opens_at) AND isfinite(closes_at)
   AND closes_at>opens_at AND closes_at<=opens_at+interval '1 hour'),
 FOREIGN KEY(trainer,revision) REFERENCES public.creator_prices(trainer_id,revision)
);
ALTER TABLE public.qa_membership_fixtures ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.qa_membership_fixtures FROM PUBLIC,anon,authenticated,service_role;
GRANT SELECT ON public.qa_membership_fixtures TO service_role;
ALTER TABLE public.creator_orders ADD COLUMN qa_fixture_id uuid REFERENCES public.qa_membership_fixtures(id);

CREATE FUNCTION tryumph_internal.freeze_creator_tier(p_tier smallint,p_publish boolean,owner_id uuid,p_qa boolean)
RETURNS integer LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_temp AS $$
DECLARE d creator_tier_drafts%ROWTYPE; next_revision integer;
BEGIN
 IF owner_id IS NULL OR p_tier IS NULL OR p_tier NOT BETWEEN 1 AND 3 OR p_publish IS NULL THEN
   RAISE EXCEPTION 'Invalid tier publication';
 END IF;
 PERFORM pg_advisory_xact_lock(hashtext('creator-tiers:' || owner_id));
 IF NOT p_publish THEN
   DELETE FROM creator_published_tiers WHERE trainer_id=owner_id AND tier_no=p_tier;
   RETURN NULL;
 END IF;
 IF NOT creator_can_sell(owner_id) OR NOT EXISTS (SELECT 1 FROM creator_commerce WHERE singleton AND enabled<>p_qa) THEN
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
 IF NOT p_qa AND EXISTS (
   SELECT 1 FROM creator_published_tiers t JOIN creator_prices p USING(trainer_id,revision)
   WHERE t.trainer_id=owner_id AND t.tier_no=p_tier AND p.price_cents=d.price_cents
     AND p.tier_title=d.title AND p.tier_description=d.description
     AND p.tier_benefits=d.benefits AND p.tier_commission_bps=d.commission_bps
 ) THEN RETURN NULL; END IF;
 INSERT INTO creator_prices(trainer_id,revision,price_cents,tier_no,tier_title,tier_description,tier_benefits,tier_commission_bps)
 VALUES(owner_id,next_revision,d.price_cents,d.tier_no,d.title,d.description,d.benefits,d.commission_bps);
 IF NOT p_qa THEN
 INSERT INTO creator_published_tiers VALUES(owner_id,p_tier,next_revision)
 ON CONFLICT(trainer_id,tier_no) DO UPDATE SET revision=excluded.revision;
 END IF;
 RETURN next_revision;
END $$;

CREATE OR REPLACE FUNCTION public.publish_creator_tier(p_tier smallint, p_publish boolean)
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
BEGIN
 PERFORM tryumph_internal.freeze_creator_tier(p_tier,p_publish,auth.uid(),false);
END
$$;

-- Provision only an unpublished, buyer-bound test snapshot. The normal pricing rules still apply.
CREATE FUNCTION public.prepare_qa_membership_fixture(p_fixture uuid,p_buyer uuid,p_trainer uuid,p_tier smallint,
 p_customer text,p_opens timestamptz,p_closes timestamptz)
RETURNS integer LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
DECLARE rev integer;
BEGIN
 IF p_buyer=p_trainer OR NOT public.account_can_act(p_buyer,false) OR
   p_opens < now()-interval '5 minutes' OR p_opens > now()+interval '1 day'
 THEN RAISE EXCEPTION 'Invalid synthetic membership fixture'; END IF;
 rev:=tryumph_internal.freeze_creator_tier(p_tier,true,p_trainer,true);
 INSERT INTO public.qa_membership_fixtures(id,buyer,trainer,tier,revision,destination,customer,opens_at,closes_at)
 SELECT p_fixture,p_buyer,p_trainer,p_tier,rev,stripe_account_id,p_customer,p_opens,p_closes
 FROM public.trainer_accounts WHERE user_id=p_trainer AND payouts_enabled;
 IF NOT FOUND THEN RAISE EXCEPTION 'Sandbox trainer account required'; END IF;
 RETURN rev;
END
$$;
REVOKE ALL ON FUNCTION tryumph_internal.freeze_creator_tier(smallint,boolean,uuid,boolean),
 public.prepare_qa_membership_fixture(uuid,uuid,uuid,smallint,text,timestamptz,timestamptz)
 FROM PUBLIC,anon,authenticated,service_role;
GRANT EXECUTE ON FUNCTION public.prepare_qa_membership_fixture(uuid,uuid,uuid,smallint,text,timestamptz,timestamptz) TO service_role;

CREATE FUNCTION tryumph_internal.begin_scoped_creator_tier_order(p_user uuid,p_trainer uuid,p_tier smallint,p_revision integer,p_fixture uuid)
RETURNS SETOF public.creator_orders LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_temp AS $$
DECLARE o creator_orders%ROWTYPE; p creator_prices%ROWTYPE; c creator_commerce%ROWTYPE;
BEGIN
 PERFORM pg_advisory_xact_lock(hashtext('creator-order:'||p_user||':'||p_trainer));
 IF p_user IS NULL OR p_user=p_trainer OR NOT account_can_act(p_user,false) OR NOT creator_can_sell(p_trainer)
   OR NOT EXISTS(SELECT 1 FROM creator_offers WHERE trainer_id=p_trainer AND NOT blocked) THEN
   RAISE EXCEPTION 'Monthly checkout disabled or trainer unavailable';
 END IF;
 SELECT * INTO c FROM creator_commerce WHERE singleton;
 IF p_fixture IS NULL AND NOT c.enabled THEN RAISE EXCEPTION 'Monthly checkout disabled'; END IF;
 IF p_fixture IS NOT NULL AND (c.enabled OR NOT EXISTS(
   SELECT 1 FROM public.qa_membership_fixtures f WHERE f.id=p_fixture AND f.buyer=p_user AND f.trainer=p_trainer
     AND f.tier=p_tier AND f.revision=p_revision AND now() BETWEEN f.opens_at AND f.closes_at
     AND f.destination=(SELECT stripe_account_id FROM public.trainer_accounts WHERE user_id=p_trainer)
   FOR SHARE
 )) THEN RAISE EXCEPTION 'QA membership fixture is closed'; END IF;
 SELECT * INTO o FROM creator_orders WHERE user_id=p_user AND trainer_id=p_trainer
 AND (state='pending' OR (state='confirmed' AND billing_status NOT IN ('canceled','incomplete_expired')))
 ORDER BY created_at DESC LIMIT 1 FOR UPDATE;
 IF FOUND THEN
   IF o.qa_fixture_id IS DISTINCT FROM p_fixture THEN
     RAISE EXCEPTION 'An existing membership belongs to a different checkout scope';
   END IF;
   -- Let the server reconcile an expired, unpaid Stripe session before a tier switch.
   IF o.revision=p_revision AND NOT EXISTS (
     SELECT 1 FROM creator_prices v WHERE v.trainer_id=p_trainer AND v.revision=o.revision AND v.tier_no=p_tier
   ) THEN RAISE EXCEPTION 'Membership tier or price changed. Refresh before subscribing.'; END IF;
   RETURN NEXT o;
   RETURN;
 END IF;
 IF p_fixture IS NULL THEN
   SELECT v.* INTO p FROM creator_published_tiers t JOIN creator_prices v USING(trainer_id,revision)
   WHERE t.trainer_id=p_trainer AND t.tier_no=p_tier AND t.revision=p_revision FOR SHARE OF t;
 ELSE
   SELECT * INTO p FROM creator_prices WHERE trainer_id=p_trainer AND tier_no=p_tier AND revision=p_revision;
 END IF;
 IF NOT FOUND OR NOT creator_tier_price_allowed(p.price_cents,p.tier_benefits) THEN
   RAISE EXCEPTION 'Membership tier or price changed. Refresh before subscribing.';
 END IF;
 IF creator_has_access(p_user,p_trainer) THEN RAISE EXCEPTION 'Already subscribed through a paid period'; END IF;
 INSERT INTO creator_orders(user_id,trainer_id,revision,price_cents,commission_bps,terms_version,destination,qa_fixture_id,expires_at)
 SELECT p_user,p_trainer,p.revision,p.price_cents,p.tier_commission_bps,CASE WHEN p_fixture IS NULL THEN c.terms_version ELSE 'qa-membership-fixture-v1' END,stripe_account_id,p_fixture,
   least(now()+interval '45 minutes',coalesce((SELECT closes_at FROM qa_membership_fixtures WHERE id=p_fixture),'infinity'))
 FROM trainer_accounts WHERE user_id=p_trainer AND payouts_enabled AND
   (p_fixture IS NULL OR stripe_account_id=(SELECT destination FROM qa_membership_fixtures WHERE id=p_fixture))
 RETURNING * INTO o;
 IF FOUND THEN RETURN NEXT o; END IF;
END $$;

CREATE OR REPLACE FUNCTION public.begin_creator_tier_order(p_user uuid,p_trainer uuid,p_tier smallint,p_revision integer)
RETURNS SETOF public.creator_orders LANGUAGE sql SECURITY DEFINER SET search_path='' AS $$
 SELECT * FROM tryumph_internal.begin_scoped_creator_tier_order(p_user,p_trainer,p_tier,p_revision,NULL)
$$;

CREATE FUNCTION public.begin_qa_creator_tier_order(p_user uuid,p_trainer uuid,p_tier smallint,p_revision integer,p_fixture uuid)
RETURNS SETOF public.creator_orders LANGUAGE sql SECURITY DEFINER SET search_path='' AS $$
 SELECT f.* FROM (SELECT p_fixture AS id WHERE p_fixture IS NOT NULL) q
 CROSS JOIN LATERAL tryumph_internal.begin_scoped_creator_tier_order(p_user,p_trainer,p_tier,p_revision,q.id) f
$$;
REVOKE ALL ON FUNCTION tryumph_internal.begin_scoped_creator_tier_order(uuid,uuid,smallint,integer,uuid),
 public.begin_qa_creator_tier_order(uuid,uuid,smallint,integer,uuid) FROM PUBLIC,anon,authenticated,service_role;
GRANT EXECUTE ON FUNCTION public.begin_qa_creator_tier_order(uuid,uuid,smallint,integer,uuid) TO service_role;

CREATE OR REPLACE FUNCTION public.claim_creator_payout(p_order uuid) RETURNS SETOF public.creator_transfer_operations LANGUAGE plpgsql SECURITY DEFINER SET search_path=public,pg_temp AS $$
DECLARE o creator_receipts%ROWTYPE;x creator_transfer_operations%ROWTYPE;desired integer;actual integer;amount integer;n integer;
BEGIN
 SELECT * INTO o FROM creator_receipts WHERE id=p_order FOR UPDATE;IF o.paid_at IS NULL OR EXISTS(SELECT 1 FROM creator_orders WHERE id=o.order_id AND qa_fixture_id IS NOT NULL) THEN RETURN; END IF;
 SELECT * INTO x FROM creator_transfer_operations WHERE order_id=o.id AND provider_id IS NULL;
 IF FOUND THEN
  IF x.created_at<now()-interval '23 hours' THEN RAISE EXCEPTION 'Ambiguous payout requires provider reconciliation'; END IF;
  IF x.lease_until>now() THEN RETURN; END IF;
 ELSE
  desired=floor(greatest(o.price_cents-o.refunded_cents-o.fee_cents,0)::bigint*(10000-o.commission_bps)::numeric/10000);
  IF o.refund_pending OR EXISTS(SELECT 1 FROM creator_disputes WHERE order_id=o.id AND status IN ('open','lost')) THEN desired=0; END IF;
  SELECT coalesce(sum(CASE WHEN pay.kind='transfer' THEN pay.amount ELSE -pay.amount END),0) INTO actual FROM creator_transfer_operations pay WHERE pay.order_id=o.id AND pay.provider_id IS NOT NULL;
  IF actual=desired THEN UPDATE creator_receipts SET payout_dirty=false WHERE id=o.id;RETURN; END IF;SELECT coalesce(max(sequence),0)+1 INTO n FROM creator_transfer_operations WHERE order_id=o.id;
  IF actual<desired THEN
   INSERT INTO creator_transfer_operations(order_id,sequence,kind,amount) VALUES(o.id,n,'transfer',desired-actual) RETURNING * INTO x;
  ELSE
   SELECT t.* INTO x FROM creator_transfer_operations t WHERE t.order_id=o.id AND t.kind='transfer' AND t.provider_id IS NOT NULL AND t.amount>(SELECT coalesce(sum(r.amount),0) FROM creator_transfer_operations r WHERE r.order_id=o.id AND r.kind='reversal' AND r.transfer_id=t.provider_id AND r.provider_id IS NOT NULL) ORDER BY t.sequence LIMIT 1;
   amount=least(actual-desired,x.amount-(SELECT coalesce(sum(r.amount),0) FROM creator_transfer_operations r WHERE r.order_id=o.id AND r.kind='reversal' AND r.transfer_id=x.provider_id AND r.provider_id IS NOT NULL));
   INSERT INTO creator_transfer_operations(order_id,sequence,kind,amount,transfer_id) VALUES(o.id,n,'reversal',amount,x.provider_id) RETURNING * INTO x;
  END IF;
 END IF;
 UPDATE creator_transfer_operations SET lease_until=now()+interval '2 minutes' WHERE id=x.id RETURNING * INTO x;RETURN NEXT x;
END $$;

CREATE FUNCTION public.qa_membership_offer_active(p_order uuid)
RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path='' AS $$
 SELECT EXISTS (SELECT 1 FROM public.creator_orders o JOIN public.qa_membership_fixtures f
   ON f.id=o.qa_fixture_id AND f.trainer=o.trainer_id AND f.buyer=o.user_id
   JOIN public.creator_offers offer ON offer.trainer_id=f.trainer
   WHERE o.id=p_order AND NOT offer.blocked)
$$;
REVOKE ALL ON FUNCTION public.qa_membership_offer_active(uuid) FROM PUBLIC,anon,authenticated,service_role;
GRANT EXECUTE ON FUNCTION public.qa_membership_offer_active(uuid) TO service_role;

CREATE OR REPLACE FUNCTION public.record_creator_invoice(p_order uuid,p_invoice text,p_intent text,p_gross integer,p_fee integer,p_refunded integer,p_start timestamptz,p_end timestamptz,p_paid timestamptz) RETURNS uuid LANGUAGE plpgsql SECURITY DEFINER SET search_path=public,pg_temp AS $$
DECLARE o creator_orders%ROWTYPE;r creator_receipts%ROWTYPE;eligible boolean;
BEGIN
 SELECT * INTO o FROM creator_orders WHERE id=p_order FOR UPDATE;
 IF o.subscription_id IS NULL OR o.price_cents<>p_gross OR p_fee NOT BETWEEN 0 AND p_gross OR p_refunded NOT BETWEEN 0 AND p_gross OR p_start>p_paid+interval '5 minutes' OR p_paid>clock_timestamp()+(CASE WHEN o.qa_fixture_id IS NULL THEN interval '5 minutes' ELSE interval '95 days' END) THEN RAISE EXCEPTION 'Invalid confirmed recurring payment'; END IF;
 SELECT * INTO r FROM creator_receipts WHERE invoice_id=p_invoice FOR UPDATE;
 IF FOUND THEN
  IF r.order_id<>p_order OR r.intent_id<>p_intent OR r.price_cents<>p_gross OR r.fee_cents<>p_fee OR r.period_start<>p_start OR r.period_end<>p_end THEN RAISE EXCEPTION 'Invoice replay mismatch'; END IF;
  UPDATE creator_receipts SET refunded_cents=greatest(refunded_cents,p_refunded),payout_dirty=true WHERE id=r.id;RETURN r.id;
 END IF;
 eligible=creator_can_sell(o.trainer_id) AND NOT o.renewal_stop_requested AND (
   creator_order_offer_active(o.trainer_id,o.revision) OR
   (o.qa_fixture_id IS NOT NULL AND qa_membership_offer_active(o.id))
 );
 INSERT INTO creator_receipts(order_id,invoice_id,intent_id,user_id,trainer_id,destination,price_cents,fee_cents,commission_bps,refunded_cents,fulfillable,refund_pending,period_start,period_end,paid_at) VALUES(o.id,p_invoice,p_intent,o.user_id,o.trainer_id,o.destination,p_gross,p_fee,o.commission_bps,p_refunded,eligible,NOT eligible,p_start,p_end,p_paid) RETURNING * INTO r;
 IF NOT eligible THEN INSERT INTO creator_refund_jobs(receipt_id,reason) VALUES(r.id,'Trainer ineligible or renewal stopped at settlement'); END IF;
 INSERT INTO trybe_memberships(user_id,trybe_id) VALUES(o.user_id,'coach-'||o.trainer_id::text) ON CONFLICT DO NOTHING;RETURN r.id;
END $$;

-- Time-travel evidence is confined to this synthetic order. Normal app entitlement keeps its real clock.
CREATE FUNCTION public.qa_membership_access_at(p_order uuid,p_buyer uuid,p_at timestamptz)
RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path='' AS $$
 SELECT public.account_can_act(p_buyer,false) AND EXISTS(
   SELECT 1 FROM public.creator_orders o JOIN public.creator_receipts r ON r.order_id=o.id
   JOIN public.creator_offers offer ON offer.trainer_id=o.trainer_id
   WHERE o.id=p_order AND o.user_id=p_buyer AND o.qa_fixture_id IS NOT NULL AND NOT offer.blocked
     AND isfinite(p_at) AND p_at<=now()+interval '95 days' AND r.period_start<=p_at AND r.period_end>p_at
     AND r.fulfillable AND NOT r.refund_pending AND r.refunded_cents=0
     AND NOT EXISTS (SELECT 1 FROM public.creator_disputes d WHERE d.order_id=r.id AND d.status IN ('open','lost'))
 )
$$;
REVOKE ALL ON FUNCTION public.qa_membership_access_at(uuid,uuid,timestamptz) FROM PUBLIC,anon,authenticated,service_role;
GRANT EXECUTE ON FUNCTION public.qa_membership_access_at(uuid,uuid,timestamptz) TO service_role;
COMMIT;
