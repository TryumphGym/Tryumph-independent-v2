BEGIN;

ALTER TABLE public.notification_preferences
  ADD COLUMN quiet_start smallint,
  ADD COLUMN quiet_end smallint,
  ADD COLUMN quiet_timezone text,
  ADD CONSTRAINT notification_quiet_hours_consistent CHECK (
    (quiet_start IS NULL AND quiet_end IS NULL AND quiet_timezone IS NULL)
    OR (
      quiet_start IS NOT NULL AND quiet_end IS NOT NULL AND quiet_timezone IS NOT NULL
      AND quiet_start BETWEEN 0 AND 1439 AND quiet_end BETWEEN 0 AND 1439
      AND quiet_start <> quiet_end AND length(quiet_timezone) BETWEEN 1 AND 128
    )
  );

CREATE FUNCTION public.validate_notification_quiet_timezone()
RETURNS trigger LANGUAGE plpgsql SET search_path = '' AS $$
BEGIN
  IF NEW.quiet_timezone IS NOT NULL AND NOT EXISTS (
    SELECT 1 FROM pg_catalog.pg_timezone_names WHERE name = NEW.quiet_timezone
  ) THEN
    RAISE EXCEPTION 'Invalid quiet hours time zone' USING ERRCODE = '22023';
  END IF;
  RETURN NEW;
END;
$$;
CREATE TRIGGER notification_quiet_timezone
  BEFORE INSERT OR UPDATE OF quiet_timezone ON public.notification_preferences
  FOR EACH ROW EXECUTE FUNCTION public.validate_notification_quiet_timezone();

COMMIT;
