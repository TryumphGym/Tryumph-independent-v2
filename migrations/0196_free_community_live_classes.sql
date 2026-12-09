BEGIN;
-- Preserve paid classes and introduce an independently approved $0 scheduled class.
-- Disabling creation does not revoke access to existing free classes.
CREATE TABLE public.free_community_live_policy (
 singleton boolean PRIMARY KEY DEFAULT true CHECK(singleton),
 creation_enabled boolean NOT NULL DEFAULT false
);
INSERT INTO public.free_community_live_policy DEFAULT VALUES;
ALTER TABLE public.free_community_live_policy ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.free_community_live_policy FROM PUBLIC,anon,authenticated;
GRANT SELECT,UPDATE ON public.free_community_live_policy TO service_role;
ALTER TABLE public.live_sessions DROP CONSTRAINT live_sessions_price_cents_check;
ALTER TABLE public.live_sessions ADD CONSTRAINT live_sessions_price_cents_check
 CHECK(price_cents=500 OR (price_cents=0 AND session_type='scheduled'));
CREATE FUNCTION tryumph_internal.guard_free_class_price()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
BEGIN
 IF TG_OP='UPDATE' THEN
  IF NEW.price_cents IS DISTINCT FROM OLD.price_cents THEN RAISE EXCEPTION 'Class price is immutable; cancel and create a new class'; END IF;
 ELSE
  IF NEW.price_cents=0 AND NOT EXISTS(SELECT 1 FROM public.free_community_live_policy WHERE singleton AND creation_enabled) THEN
   RAISE EXCEPTION 'Free community class creation is not enabled';
  END IF;
 END IF;
 RETURN NEW;
END;
$$;
CREATE TRIGGER guard_free_class_price BEFORE INSERT OR UPDATE OF price_cents ON public.live_sessions
 FOR EACH ROW EXECUTE FUNCTION tryumph_internal.guard_free_class_price();
CREATE FUNCTION public.free_community_live_creation_enabled()
RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path='' AS $$
 SELECT coalesce(public.trainer_is_eligible(auth.uid(),true),false)
  AND EXISTS(SELECT 1 FROM public.free_community_live_policy WHERE singleton AND creation_enabled)
$$;

-- Existing reservation rows provide reminder and capacity integration. A free row
-- never has a payment reference, never uses the paid status and is not a receipt.
CREATE FUNCTION tryumph_internal.guard_free_live_financial_fields()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
BEGIN
 IF EXISTS(SELECT 1 FROM public.live_sessions s WHERE s.id=NEW.session_id AND s.price_cents=0)
 AND (NEW.status='paid' OR NEW.wallet_lot_id IS NOT NULL OR NEW.wallet_redemption_id IS NOT NULL OR NEW.stripe_checkout_session_id IS NOT NULL)
 THEN RAISE EXCEPTION 'Free classes cannot contain paid access or wallet redemption'; END IF;
 RETURN NEW;
END;
$$;
CREATE TRIGGER guard_free_live_financial_fields BEFORE INSERT OR UPDATE ON public.live_room_access
 FOR EACH ROW EXECUTE FUNCTION tryumph_internal.guard_free_live_financial_fields();

CREATE FUNCTION tryumph_internal.free_live_member_allowed(p_member uuid,p_session uuid)
RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path='' AS $$
 SELECT EXISTS(SELECT 1 FROM public.live_sessions s WHERE s.id=p_session AND s.price_cents=0
 AND s.session_type='scheduled' AND s.status IN ('scheduled','live') AND s.trainer_id<>p_member
 AND s.starts_at+s.minutes*interval '1 minute'>now()
 AND public.trainer_is_eligible(s.trainer_id,true) AND public.account_can_act(p_member,false)
 AND EXISTS(SELECT 1 FROM public.profiles WHERE id=p_member AND role='member')
 AND NOT EXISTS(SELECT 1 FROM public.message_controls c WHERE c.blocked AND ((c.user_id=p_member AND c.other_id=s.trainer_id) OR (c.user_id=s.trainer_id AND c.other_id=p_member))))
$$;

ALTER FUNCTION public.reserve_live_class(uuid,uuid) RENAME TO reserve_live_class_v195;
REVOKE ALL ON FUNCTION public.reserve_live_class_v195(uuid,uuid) FROM PUBLIC,anon,authenticated,service_role;
CREATE FUNCTION public.reserve_live_class(p_user_id uuid,p_session_id uuid)
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
DECLARE s public.live_sessions%ROWTYPE;
BEGIN
 SELECT * INTO s FROM public.live_sessions WHERE id=p_session_id FOR UPDATE;
 IF NOT FOUND OR s.price_cents<>0 THEN PERFORM public.reserve_live_class_v195(p_user_id,p_session_id); RETURN; END IF;
 IF NOT tryumph_internal.free_live_member_allowed(p_user_id,p_session_id) THEN RAISE EXCEPTION 'Free class unavailable'; END IF;
 PERFORM public.assert_live_seat_available(p_user_id,p_session_id);
 INSERT INTO public.live_room_access(session_id,user_id,status) VALUES(p_session_id,p_user_id,'pending')
 ON CONFLICT(session_id,user_id) DO UPDATE SET status='pending';
 PERFORM public.notify_account(p_user_id,'reserved:'||p_session_id,'session','Free community class reserved: '||s.title||'. No payment or token is required.','/live');
END;
$$;

ALTER FUNCTION public.set_live_reservation(uuid,boolean) RENAME TO set_live_reservation_v195;
REVOKE ALL ON FUNCTION public.set_live_reservation_v195(uuid,boolean) FROM PUBLIC,anon,authenticated,service_role;
CREATE FUNCTION public.set_live_reservation(p_session uuid,p_reserved boolean)
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
DECLARE member uuid:=auth.uid(); s public.live_sessions%ROWTYPE;
BEGIN
 SELECT * INTO s FROM public.live_sessions WHERE id=p_session FOR UPDATE;
 IF NOT FOUND OR s.price_cents<>0 THEN PERFORM public.set_live_reservation_v195(p_session,p_reserved); RETURN; END IF;
 IF member IS NULL OR p_reserved IS NULL THEN RAISE EXCEPTION 'Sign in first'; END IF;
 IF p_reserved THEN PERFORM public.reserve_live_class(member,p_session);
 ELSE DELETE FROM public.live_room_access WHERE session_id=p_session AND user_id=member AND status='pending' AND first_joined_at IS NULL; END IF;
 UPDATE public.profiles SET reservations=(SELECT coalesce(jsonb_agg(v),'[]'::jsonb) FROM
  (SELECT value v FROM jsonb_array_elements(reservations) WHERE value<>to_jsonb(p_session::text)
   UNION SELECT to_jsonb(p_session::text) WHERE p_reserved) dedup) WHERE id=member;
END;
$$;

ALTER FUNCTION public.consume_attended_live_token(uuid,uuid) RENAME TO consume_attended_live_token_v195;
REVOKE ALL ON FUNCTION public.consume_attended_live_token_v195(uuid,uuid) FROM PUBLIC,anon,authenticated,service_role;
CREATE FUNCTION public.consume_attended_live_token(p_user_id uuid,p_session_id uuid)
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
DECLARE s public.live_sessions%ROWTYPE;
BEGIN
 SELECT * INTO s FROM public.live_sessions WHERE id=p_session_id FOR UPDATE;
 IF NOT FOUND OR s.price_cents<>0 THEN PERFORM public.consume_attended_live_token_v195(p_user_id,p_session_id); RETURN; END IF;
 IF NOT tryumph_internal.free_live_member_allowed(p_user_id,p_session_id) OR s.starts_at>now()+interval '10 minutes'
 THEN RAISE EXCEPTION 'Free class attendance unavailable'; END IF;
 PERFORM public.assert_live_seat_available(p_user_id,p_session_id);
 IF NOT EXISTS(SELECT 1 FROM public.live_room_access WHERE session_id=p_session_id AND user_id=p_user_id AND status='pending') THEN
  RAISE EXCEPTION 'Free reservation required';
 END IF;
 UPDATE public.live_room_access SET first_joined_at=now()
 WHERE session_id=p_session_id AND user_id=p_user_id AND status='pending' AND first_joined_at IS NULL;
 IF FOUND THEN PERFORM public.notify_friend_attendance(p_user_id,p_session_id); END IF;
END;
$$;

CREATE FUNCTION public.authorize_free_live_member(p_member uuid,p_session uuid)
RETURNS boolean LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
BEGIN
 IF NOT tryumph_internal.free_live_member_allowed(p_member,p_session)
 OR NOT EXISTS(SELECT 1 FROM public.live_room_access WHERE session_id=p_session AND user_id=p_member AND status='pending')
 THEN RAISE EXCEPTION 'Free reservation required or class unavailable'; END IF;
 PERFORM public.assert_live_seat_available(p_member,p_session);
 RETURN true;
END;
$$;

ALTER FUNCTION public.get_live_checkout_intent(uuid,uuid) RENAME TO get_live_checkout_intent_v195;
REVOKE ALL ON FUNCTION public.get_live_checkout_intent_v195(uuid,uuid) FROM PUBLIC,anon,authenticated,service_role;
CREATE FUNCTION public.get_live_checkout_intent(p_user_id uuid,p_session_id uuid)
RETURNS uuid LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
BEGIN
 IF EXISTS(SELECT 1 FROM public.live_sessions WHERE id=p_session_id AND price_cents=0) THEN RAISE EXCEPTION 'Free class has no checkout'; END IF;
 RETURN public.get_live_checkout_intent_v195(p_user_id,p_session_id);
END;
$$;

-- Verified free members can participate in existing classroom moderation and
-- water-break state without being treated as a paid sponsorship audience.
CREATE OR REPLACE FUNCTION public.live_class_chat_actor(p_actor uuid, p_session uuid)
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
          AND a.user_id = p_actor AND (a.status = 'paid' OR (class.price_cents=0 AND a.status='pending')) AND a.first_joined_at IS NOT NULL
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
CREATE OR REPLACE FUNCTION tryumph_internal.live_sponsor_class(p_actor uuid, p_session uuid, p_break uuid)
RETURNS public.live_sessions LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE
  room public.live_sessions;
BEGIN
  IF public.live_class_chat_actor(p_actor, p_session) THEN RETURN NULL; END IF;
  SELECT * INTO room FROM public.live_sessions WHERE id = p_session;
  IF room.price_cents <> 500 OR room.session_type <> 'scheduled' OR room.category ~* 'youth|homeschool|nutrition' OR NOT public.live_class_chat_visible(p_actor, room.trainer_id)
    OR public.creator_has_access(p_actor, room.trainer_id)
    OR EXISTS (SELECT 1 FROM public.subscriber_live_access
      WHERE session_id = p_session AND user_id = p_actor AND paid_rebooked_at IS NULL)
  THEN RETURN NULL; END IF;
  PERFORM 1 FROM public.trainer_live_sponsor_preferences
    WHERE trainer_id = room.trainer_id AND NOT opted_out FOR SHARE;
  IF NOT FOUND THEN RETURN NULL; END IF;
  PERFORM 1 FROM public.live_class_water_breaks
    WHERE session_id = p_session AND id = p_break AND resumed_at IS NULL
      AND started_at <= clock_timestamp() AND ends_at > clock_timestamp() FOR SHARE;
  IF NOT FOUND THEN RETURN NULL; END IF;
  RETURN room;
END;
$$;

REVOKE ALL ON FUNCTION tryumph_internal.guard_free_class_price(),tryumph_internal.guard_free_live_financial_fields(),tryumph_internal.free_live_member_allowed(uuid,uuid),public.free_community_live_creation_enabled(),public.reserve_live_class(uuid,uuid),public.set_live_reservation(uuid,boolean),public.consume_attended_live_token(uuid,uuid),public.authorize_free_live_member(uuid,uuid),public.get_live_checkout_intent(uuid,uuid) FROM PUBLIC,anon,authenticated,service_role;
GRANT EXECUTE ON FUNCTION public.free_community_live_creation_enabled(),public.set_live_reservation(uuid,boolean) TO authenticated;
GRANT EXECUTE ON FUNCTION public.reserve_live_class(uuid,uuid),public.consume_attended_live_token(uuid,uuid),public.authorize_free_live_member(uuid,uuid),public.get_live_checkout_intent(uuid,uuid) TO service_role;
-- Free classes cannot reserve or consume a membership live allowance even
-- through a direct service-role admission call.
ALTER FUNCTION public.admit_creator_live(uuid,uuid) RENAME TO admit_creator_live_v195;
REVOKE ALL ON FUNCTION public.admit_creator_live_v195(uuid,uuid) FROM PUBLIC,anon,authenticated,service_role;
CREATE FUNCTION public.admit_creator_live(p_user uuid,p_session uuid)
RETURNS timestamptz LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
BEGIN
 IF EXISTS(SELECT 1 FROM public.live_sessions WHERE id=p_session AND price_cents=0) THEN RETURN NULL; END IF;
 RETURN public.admit_creator_live_v195(p_user,p_session);
END;
$$;
REVOKE ALL ON FUNCTION public.admit_creator_live(uuid,uuid) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.admit_creator_live(uuid,uuid) TO service_role;

CREATE FUNCTION tryumph_internal.guard_free_subscriber_admission()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
BEGIN
 IF EXISTS(SELECT 1 FROM public.live_sessions WHERE id=NEW.session_id AND price_cents=0) THEN
  RAISE EXCEPTION 'Free classes do not use membership live allowances';
 END IF;
 RETURN NEW;
END;
$$;
CREATE TRIGGER guard_free_subscriber_admission BEFORE INSERT OR UPDATE ON public.subscriber_live_access
 FOR EACH ROW EXECUTE FUNCTION tryumph_internal.guard_free_subscriber_admission();
REVOKE ALL ON FUNCTION tryumph_internal.guard_free_subscriber_admission() FROM PUBLIC,anon,authenticated,service_role;

-- Preserve the existing notification authority, preference checks and dedupe.
CREATE OR REPLACE FUNCTION public.generate_live_session_reminders()
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
DECLARE r record;
BEGIN
 FOR r IN SELECT a.user_id,s.id,s.title,s.price_cents FROM public.live_room_access a JOIN public.live_sessions s ON s.id=a.session_id
 WHERE a.status IN ('pending','paid') AND s.status IN ('scheduled','live') AND s.starts_at>now() AND s.starts_at<=now()+interval '10 minutes' LOOP
  PERFORM public.notify_account(r.user_id,'class-reminder:'||r.id,'session',r.title||
    CASE WHEN r.price_cents=0 THEN ' starts within 10 minutes. Free community class; no payment or token required.'
    ELSE ' starts within 10 minutes. Reservation is free; a token is spent on verified entry.' END,'/live');
 END LOOP;
END;
$$;
REVOKE ALL ON FUNCTION public.generate_live_session_reminders() FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.generate_live_session_reminders() TO service_role;

COMMIT;
