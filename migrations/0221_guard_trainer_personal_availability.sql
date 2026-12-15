BEGIN;

-- Serialize a personal block against the same trainer/day lock as private holds.
-- Paid bookings and scheduled classes continue to maintain their own rows.
CREATE FUNCTION public.guard_trainer_personal_availability()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
BEGIN
  IF NEW.source <> 'personal' THEN
    RETURN NEW;
  END IF;

  -- BEFORE triggers run before the INSERT policy check. Do not let
  -- the conflict error disclose someone else's pending booking.
  IF current_setting('role', true) IN ('anon', 'authenticated')
    AND auth.uid()::text IS DISTINCT FROM NEW.trainer_id THEN
    RAISE EXCEPTION 'Trainer calendar access required' USING ERRCODE = '42501';
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM public.profiles
    WHERE id::text = NEW.trainer_id AND role = 'trainer'
      AND public.account_can_act(id, false)
  ) THEN
    RAISE EXCEPTION 'Trainer calendar access required' USING ERRCODE = '42501';
  END IF;

  IF NEW.time NOT IN ('ALL', '07:00', '09:00', '12:00', '15:00', '19:00') THEN
    RAISE EXCEPTION 'Invalid availability time' USING ERRCODE = '22023';
  END IF;

  PERFORM pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtext(NEW.trainer_id || NEW.day::text));
  IF EXISTS (
    SELECT 1 FROM public.private_booking_holds
    WHERE trainer_id = NEW.trainer_id::uuid AND day = NEW.day
      AND expires_at > now() AND (NEW.time = 'ALL' OR time = NEW.time)
  ) THEN
    RAISE EXCEPTION 'This time has a pending private reservation' USING ERRCODE = '23505';
  END IF;
  RETURN NEW;
END;
$$;

REVOKE ALL ON FUNCTION public.guard_trainer_personal_availability() FROM PUBLIC, anon, authenticated;
CREATE TRIGGER guard_trainer_personal_availability
BEFORE INSERT OR UPDATE OF trainer_id, day, time, source ON public.trainer_busy
FOR EACH ROW EXECUTE FUNCTION public.guard_trainer_personal_availability();

COMMIT;
