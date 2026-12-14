BEGIN;

-- Membership activity uses separate authoritative ledgers. Both paths use the
-- same offer attribution and deduplication as individually enrolled activity.
CREATE FUNCTION tryumph_internal.spotlight_membership_program_enrollment()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
BEGIN
  PERFORM tryumph_internal.record_spotlight_outcome(NEW.user_id,NEW.program_id,'program');
  RETURN NEW;
END;
$$;

CREATE FUNCTION tryumph_internal.spotlight_membership_live_entry()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
BEGIN
  IF NEW.attended_at IS NOT NULL AND NEW.paid_rebooked_at IS NULL
     AND (TG_OP='INSERT' OR OLD.attended_at IS NULL) THEN
    PERFORM tryumph_internal.record_spotlight_outcome(NEW.user_id,NEW.session_id,'live');
  END IF;
  RETURN NEW;
END;
$$;

CREATE TRIGGER spotlight_membership_program_enrollment AFTER INSERT
  ON public.program_subscription_enrollments FOR EACH ROW
  EXECUTE FUNCTION tryumph_internal.spotlight_membership_program_enrollment();
CREATE TRIGGER spotlight_membership_live_entry AFTER INSERT OR UPDATE OF attended_at
  ON public.subscriber_live_access FOR EACH ROW
  EXECUTE FUNCTION tryumph_internal.spotlight_membership_live_entry();

REVOKE ALL ON FUNCTION tryumph_internal.spotlight_membership_program_enrollment(),
  tryumph_internal.spotlight_membership_live_entry() FROM PUBLIC,anon,authenticated,service_role;
COMMIT;
