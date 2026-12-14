BEGIN;

-- New accounts must attest before GoTrue inserts the user and the profile
-- trigger runs. OAuth can link/sign in to existing accounts. It cannot
-- create one without the email enrollment step, which carries the attestation.
CREATE FUNCTION tryumph_internal.require_adult_registration()
RETURNS trigger LANGUAGE plpgsql SET search_path='' AS $$
BEGIN
  IF NEW.is_anonymous IS DISTINCT FROM false
     OR NEW.email IS NULL OR btrim(NEW.email) = ''
     OR NEW.raw_app_meta_data->>'provider' IS DISTINCT FROM 'email'
     OR NEW.raw_user_meta_data->'adult_confirmed' IS DISTINCT FROM 'true'::jsonb
  THEN
    RAISE EXCEPTION 'Create an adult account with email before using other sign-in methods'
      USING ERRCODE='42501';
  END IF;
  RETURN NEW;
END
$$;
REVOKE ALL ON FUNCTION tryumph_internal.require_adult_registration()
  FROM PUBLIC, anon, authenticated, service_role;
CREATE TRIGGER require_adult_registration
  BEFORE INSERT ON auth.users
  FOR EACH ROW EXECUTE FUNCTION tryumph_internal.require_adult_registration();

COMMIT;
