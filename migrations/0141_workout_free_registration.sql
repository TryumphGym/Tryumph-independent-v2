BEGIN;
-- No paid entitlement, enrollment or transaction is created. Existing
-- workouts retain their original access. The normal owner edit/review policy
-- continues to apply when a trainer changes the setting.
ALTER TABLE public.trainer_videos
  ADD COLUMN registration_required boolean NOT NULL DEFAULT false;
-- Route a changed registration requirement through existing review rules.
CREATE FUNCTION public.guard_workout_registration_change()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $registration$
BEGIN
 IF NEW.registration_required IS DISTINCT FROM OLD.registration_required
 AND current_setting('role',true)='authenticated'
 AND NOT public.has_role(auth.uid(),'admin') THEN
   IF OLD.user_id IS DISTINCT FROM auth.uid() OR NOT public.trainer_is_eligible(auth.uid(),false)
   THEN RAISE EXCEPTION 'Verified workout owner required'; END IF;
   -- Existing media immutability triggers remain authoritative.
   NEW.review_status:='pending';
 END IF;
 RETURN NEW;
END;
$registration$;
REVOKE ALL ON FUNCTION public.guard_workout_registration_change() FROM PUBLIC,anon,authenticated;
CREATE TRIGGER workout_registration_review_guard
BEFORE UPDATE OF registration_required ON public.trainer_videos
FOR EACH ROW EXECUTE FUNCTION public.guard_workout_registration_change();
COMMIT;
