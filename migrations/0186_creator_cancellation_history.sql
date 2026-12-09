BEGIN;
-- Aggregate event-day counts only; no member IDs, booking IDs or payment data
-- retained in this analytics table. Historical records are not backfilled.
CREATE TABLE public.creator_cancellation_days (
 trainer_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
 day date NOT NULL,
 kind text NOT NULL CHECK(kind IN ('live_class','private_booking','member_live_withdrawal','membership_stop_requested','membership_cancelled')),
 events bigint NOT NULL CHECK(events>0),
 PRIMARY KEY(trainer_id,day,kind)
);
CREATE TABLE public.creator_cancellation_coverage (
 singleton boolean PRIMARY KEY DEFAULT true CHECK(singleton),
 started_at timestamptz NOT NULL DEFAULT now()
);
INSERT INTO public.creator_cancellation_coverage DEFAULT VALUES;
ALTER TABLE public.creator_cancellation_days ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.creator_cancellation_coverage ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.creator_cancellation_days,public.creator_cancellation_coverage FROM PUBLIC,anon,authenticated,service_role;

CREATE FUNCTION tryumph_internal.capture_creator_cancellation()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
DECLARE trainer uuid; kind text;
BEGIN
 IF TG_TABLE_NAME='live_sessions' THEN
  IF NEW.status='cancelled' AND OLD.status IS DISTINCT FROM 'cancelled' THEN
   trainer:=NEW.trainer_id;kind:='live_class';
  END IF;
 ELSIF TG_TABLE_NAME='private_session_access' THEN
  IF NEW.status='cancelled' AND OLD.status IS DISTINCT FROM 'cancelled' THEN
   trainer:=NEW.trainer_id;kind:='private_booking';
  END IF;
 ELSIF TG_TABLE_NAME='creator_orders' THEN
  -- Only real linked subscriptions; do not count abandoned checkout intents.
  IF NEW.subscription_id IS NOT NULL THEN
   IF NEW.billing_status='canceled' AND OLD.billing_status IS DISTINCT FROM 'canceled' THEN
    trainer:=NEW.trainer_id;kind:='membership_cancelled';
   ELSIF (NEW.renewal_stop_requested OR NEW.cancel_at_period_end)
     AND NOT (OLD.renewal_stop_requested OR OLD.cancel_at_period_end) THEN
    trainer:=NEW.trainer_id;kind:='membership_stop_requested';
   END IF;
  END IF;
 ELSE
  -- Only explicitly member-initiated removal of a future, unentered
  -- reservation. Cascading account deletion and admin cleanup are not
  -- represented as member withdrawals.
  IF auth.uid()=OLD.user_id AND current_setting('role',true)='authenticated'
   AND ((TG_TABLE_NAME='live_room_access' AND to_jsonb(OLD)->>'first_joined_at' IS NULL
       AND to_jsonb(OLD)->>'status'='pending')
    OR (TG_TABLE_NAME='subscriber_live_access' AND to_jsonb(OLD)->>'attended_at' IS NULL)) THEN
   SELECT l.trainer_id INTO trainer FROM public.live_sessions l
    WHERE l.id=OLD.session_id AND l.status='scheduled' AND l.starts_at>now() AND l.trainer_id<>OLD.user_id;
   kind:='member_live_withdrawal';
  END IF;
 END IF;
 IF trainer IS NOT NULL AND kind IS NOT NULL THEN
  INSERT INTO public.creator_cancellation_days(trainer_id,day,kind,events)
   VALUES(trainer,(now() AT TIME ZONE 'UTC')::date,kind,1)
   ON CONFLICT ON CONSTRAINT creator_cancellation_days_pkey DO UPDATE SET events=public.creator_cancellation_days.events+1;
 END IF;
 IF TG_OP='DELETE' THEN RETURN OLD; END IF;
 RETURN NEW;
EXCEPTION WHEN OTHERS THEN
 -- Analytics must never prevent a legitimate cancellation or settlement.
 RAISE WARNING 'Cancellation observation unavailable';
 IF TG_OP='DELETE' THEN RETURN OLD; END IF;
 RETURN NEW;
END;
$$;
CREATE TRIGGER capture_live_class_cancellation AFTER UPDATE OF status ON public.live_sessions
 FOR EACH ROW EXECUTE FUNCTION tryumph_internal.capture_creator_cancellation();
CREATE TRIGGER capture_private_booking_cancellation AFTER UPDATE OF status ON public.private_session_access
 FOR EACH ROW EXECUTE FUNCTION tryumph_internal.capture_creator_cancellation();
CREATE TRIGGER capture_subscription_cancellation AFTER UPDATE OF billing_status,cancel_at_period_end,renewal_stop_requested ON public.creator_orders
 FOR EACH ROW EXECUTE FUNCTION tryumph_internal.capture_creator_cancellation();
CREATE TRIGGER capture_live_member_withdrawal AFTER DELETE ON public.live_room_access
 FOR EACH ROW EXECUTE FUNCTION tryumph_internal.capture_creator_cancellation();
CREATE TRIGGER capture_subscriber_live_withdrawal AFTER DELETE ON public.subscriber_live_access
 FOR EACH ROW EXECUTE FUNCTION tryumph_internal.capture_creator_cancellation();
REVOKE ALL ON FUNCTION tryumph_internal.capture_creator_cancellation() FROM PUBLIC,anon,authenticated,service_role;

-- Preserve the existing scheduled analytics cleanup chain; retain only the
-- 90-day reporting horizon for these non-identifying daily aggregates.
ALTER FUNCTION public.purge_discovery_demand() RENAME TO purge_discovery_demand_v183;
REVOKE ALL ON FUNCTION public.purge_discovery_demand_v183() FROM PUBLIC,anon,authenticated,service_role;
CREATE FUNCTION public.purge_discovery_demand()
RETURNS bigint LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
DECLARE previous_count bigint; removed bigint;
BEGIN
 previous_count:=public.purge_discovery_demand_v183();
 DELETE FROM public.creator_cancellation_days WHERE day<(now() AT TIME ZONE 'UTC')::date-90;
 GET DIAGNOSTICS removed=ROW_COUNT;
 RETURN previous_count+removed;
END;
$$;
REVOKE ALL ON FUNCTION public.purge_discovery_demand() FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.purge_discovery_demand() TO service_role;

CREATE FUNCTION public.creator_cancellation_report(p_owner uuid,p_days integer)
RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path='' AS $$
DECLARE today date:=(now() AT TIME ZONE 'UTC')::date; first_day date; coverage timestamptz;
BEGIN
 IF p_owner IS NULL OR p_owner IS DISTINCT FROM auth.uid()
 OR NOT public.account_can_act(p_owner,false)
 OR NOT EXISTS(SELECT 1 FROM public.profiles WHERE id=p_owner AND role='trainer')
 OR public.has_role(p_owner,'admin') OR p_days IS NULL OR p_days NOT IN (7,30,90)
 THEN RAISE EXCEPTION 'Trainer and valid cancellation reporting period required' USING ERRCODE='42501'; END IF;
 SELECT started_at INTO coverage FROM public.creator_cancellation_coverage WHERE singleton;
 first_day:=greatest(today-p_days,(coverage AT TIME ZONE 'UTC')::date+1);
 RETURN (
 WITH counts AS (
  SELECT coalesce(sum(events) FILTER(WHERE kind='live_class'),0) AS live_count,
  coalesce(sum(events) FILTER(WHERE kind='private_booking'),0) AS private_count,
  coalesce(sum(events) FILTER(WHERE kind='member_live_withdrawal'),0) AS withdrawal_count,
  coalesce(sum(events) FILTER(WHERE kind='membership_stop_requested'),0) AS stop_count,
  coalesce(sum(events) FILTER(WHERE kind='membership_cancelled'),0) AS cancelled_count
  FROM public.creator_cancellation_days WHERE trainer_id=p_owner AND day>=first_day AND day<today
 )
 SELECT jsonb_build_object('from',first_day,'until',today,'coverageStartedAt',coverage,
 'liveClasses',CASE WHEN first_day<today THEN live_count END,
 'privateBookings',CASE WHEN first_day<today AND private_count>=10 THEN trunc(private_count/10)*10 END,
 'memberWithdrawals',CASE WHEN first_day<today AND withdrawal_count>=10 THEN trunc(withdrawal_count/10)*10 END,
 'renewalStops',CASE WHEN first_day<today AND stop_count>=10 THEN trunc(stop_count/10)*10 END,
 'membershipCancellations',CASE WHEN first_day<today AND cancelled_count>=10 THEN trunc(cancelled_count/10)*10 END)
 FROM counts
 );
END;
$$;
REVOKE ALL ON FUNCTION public.creator_cancellation_report(uuid,integer) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.creator_cancellation_report(uuid,integer) TO authenticated;
COMMIT;
