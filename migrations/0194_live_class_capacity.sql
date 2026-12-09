BEGIN;
-- Optional trainer-selected limit; NULL preserves existing unlimited classes.
-- Count distinct members across reservation and included membership admission.
ALTER TABLE public.live_sessions ADD COLUMN seat_capacity integer
 CHECK(seat_capacity IS NULL OR seat_capacity BETWEEN 1 AND 10000);

CREATE FUNCTION tryumph_internal.live_occupied_seats(p_session uuid,p_except uuid)
RETURNS integer LANGUAGE sql VOLATILE SECURITY DEFINER SET search_path='' AS $$
 SELECT count(*)::integer FROM (
  SELECT a.user_id FROM public.live_room_access a
   WHERE a.session_id=p_session AND a.status IN ('pending','paid')
  UNION
  SELECT a.user_id FROM public.subscriber_live_access a
   WHERE a.session_id=p_session AND (a.attended_at IS NOT NULL OR a.hold_until>now())
 ) seats WHERE p_except IS NULL OR seats.user_id<>p_except;
$$;

CREATE FUNCTION public.assert_live_seat_available(p_user uuid,p_session uuid)
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
DECLARE cls public.live_sessions%ROWTYPE;
BEGIN
 IF p_user IS NULL OR p_session IS NULL THEN RAISE EXCEPTION 'Invalid class seat'; END IF;
 -- All seat writers take the same class lock before counting, including
 -- legacy reservation RPCs and direct service-role attendance writes.
 SELECT * INTO cls FROM public.live_sessions WHERE id=p_session FOR UPDATE;
 IF NOT FOUND THEN RAISE EXCEPTION 'Class unavailable'; END IF;
 IF p_user=cls.trainer_id OR cls.seat_capacity IS NULL THEN RETURN; END IF;
 IF tryumph_internal.live_occupied_seats(p_session,p_user)>=cls.seat_capacity THEN
  RAISE EXCEPTION 'Class is full. Choose another class or try again after a cancellation.' USING ERRCODE='23514';
 END IF;
END;
$$;

CREATE FUNCTION tryumph_internal.guard_live_seat()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
BEGIN
 IF TG_TABLE_NAME='live_room_access' THEN
  IF NEW.status NOT IN ('pending','paid') THEN RETURN NEW; END IF;
 ELSE
  IF NEW.attended_at IS NULL AND (NEW.hold_until IS NULL OR NEW.hold_until<=now()) THEN RETURN NEW; END IF;
 END IF;
 PERFORM public.assert_live_seat_available(NEW.user_id,NEW.session_id);
 RETURN NEW;
END;
$$;
CREATE TRIGGER enforce_live_reservation_capacity BEFORE INSERT OR UPDATE OF session_id,user_id,status ON public.live_room_access
 FOR EACH ROW EXECUTE FUNCTION tryumph_internal.guard_live_seat();
CREATE TRIGGER enforce_subscriber_live_capacity BEFORE INSERT OR UPDATE OF session_id,user_id,hold_until,attended_at ON public.subscriber_live_access
 FOR EACH ROW EXECUTE FUNCTION tryumph_internal.guard_live_seat();

CREATE FUNCTION tryumph_internal.guard_live_capacity_edit()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
BEGIN
 IF NEW.seat_capacity IS NOT DISTINCT FROM OLD.seat_capacity THEN RETURN NEW; END IF;
 IF OLD.status NOT IN ('scheduled','live') THEN RAISE EXCEPTION 'Ended or cancelled classes cannot change capacity'; END IF;
 IF NEW.seat_capacity IS NOT NULL AND NEW.seat_capacity<tryumph_internal.live_occupied_seats(OLD.id,NULL) THEN
  RAISE EXCEPTION 'Capacity cannot be below existing reservations and admissions';
 END IF;
 RETURN NEW;
END;
$$;
CREATE TRIGGER protect_live_capacity_edit BEFORE UPDATE OF seat_capacity ON public.live_sessions
 FOR EACH ROW EXECUTE FUNCTION tryumph_internal.guard_live_capacity_edit();

-- Avoid taking a shared lock and then upgrading it during subscriber admission.
CREATE OR REPLACE FUNCTION public.admit_creator_live(p_user uuid,p_session uuid)
RETURNS timestamptz LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_temp AS $$
DECLARE s live_sessions%ROWTYPE; deadline timestamptz; month_key date;
BEGIN
 SELECT * INTO s FROM live_sessions WHERE id=p_session FOR UPDATE;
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

CREATE FUNCTION public.start_subscriber_live_with_capacity(p_title text,p_minutes integer,p_category text,p_level text,p_tags text[],p_description text,p_recording boolean,p_capacity integer)
RETURNS uuid LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
DECLARE session_id uuid;
BEGIN
 IF p_capacity IS NOT NULL AND p_capacity NOT BETWEEN 1 AND 10000 THEN RAISE EXCEPTION 'Invalid capacity'; END IF;
 session_id:=public.start_subscriber_live(p_title,p_minutes,p_category,p_level,p_tags,p_description,p_recording);
 UPDATE public.live_sessions SET seat_capacity=p_capacity WHERE id=session_id AND trainer_id=auth.uid();
 IF NOT FOUND THEN RAISE EXCEPTION 'Class creation unavailable'; END IF;
 RETURN session_id;
END;
$$;

-- Public directory exposes no attendance identities or exact small-cohort counts.
CREATE FUNCTION public.live_capacity_status(p_sessions uuid[])
RETURNS TABLE(session_id uuid,capacity integer,full boolean)
LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path='' AS $$
BEGIN
 IF p_sessions IS NULL OR cardinality(p_sessions)>24 THEN RAISE EXCEPTION 'Invalid class selection'; END IF;
 RETURN QUERY SELECT s.id,s.seat_capacity,
  s.seat_capacity IS NOT NULL AND auth.uid() IS DISTINCT FROM s.trainer_id
   AND tryumph_internal.live_occupied_seats(s.id,auth.uid())>=s.seat_capacity
 FROM public.live_sessions s WHERE s.id=ANY(p_sessions) AND s.status IN ('scheduled','live')
 AND public.trainer_is_eligible(s.trainer_id,true)
 AND (s.session_type='scheduled' OR s.trainer_id=auth.uid() OR public.creator_has_access(auth.uid(),s.trainer_id));
END;
$$;
REVOKE ALL ON FUNCTION tryumph_internal.live_occupied_seats(uuid,uuid),tryumph_internal.guard_live_seat(),tryumph_internal.guard_live_capacity_edit(),public.assert_live_seat_available(uuid,uuid),public.start_subscriber_live_with_capacity(text,integer,text,text,text[],text,boolean,integer),public.live_capacity_status(uuid[]) FROM PUBLIC,anon,authenticated,service_role;
GRANT EXECUTE ON FUNCTION public.assert_live_seat_available(uuid,uuid) TO service_role;
GRANT EXECUTE ON FUNCTION public.start_subscriber_live_with_capacity(text,integer,text,text,text[],text,boolean,integer) TO authenticated;
GRANT EXECUTE ON FUNCTION public.live_capacity_status(uuid[]) TO anon,authenticated;
COMMIT;
