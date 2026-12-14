BEGIN;

CREATE TABLE tryumph_internal.privileged_auth_policy (
  singleton boolean PRIMARY KEY DEFAULT true CHECK (singleton),
  require_admin_mfa boolean NOT NULL DEFAULT false
);
INSERT INTO tryumph_internal.privileged_auth_policy DEFAULT VALUES;
REVOKE ALL ON TABLE tryumph_internal.privileged_auth_policy FROM PUBLIC,anon,authenticated,service_role;

-- PostgREST supplies the verified token claims. User-editable auth metadata
-- cannot satisfy this check. Service jobs retain their existing authorization.
CREATE FUNCTION tryumph_internal.admin_session_has_mfa()
RETURNS boolean LANGUAGE sql STABLE SET search_path='' AS $$
  SELECT coalesce((nullif(current_setting('request.jwt.claims',true),'')::jsonb->>'aal')='aal2',false)
$$;
REVOKE ALL ON FUNCTION tryumph_internal.admin_session_has_mfa() FROM PUBLIC,anon,authenticated,service_role;

CREATE OR REPLACE FUNCTION public.has_role(_user_id uuid,_role public.app_role)
RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path='' AS $$
  SELECT EXISTS(SELECT 1 FROM public.user_roles WHERE user_id=_user_id AND role=_role)
    AND (
      _role<>'admin' OR current_setting('role',true) NOT IN ('authenticated','anon')
      OR NOT coalesce((SELECT require_admin_mfa FROM tryumph_internal.privileged_auth_policy WHERE singleton),true)
      OR (auth.uid() IS NOT NULL AND public.account_can_act(auth.uid(),false)
        AND tryumph_internal.admin_session_has_mfa())
    )
$$;

CREATE FUNCTION public.privileged_mfa_required()
RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path='' AS $$
  SELECT EXISTS(SELECT 1 FROM public.user_roles WHERE user_id=auth.uid() AND role='admin')
    AND public.account_can_act(auth.uid(),false)
    AND coalesce((SELECT require_admin_mfa FROM tryumph_internal.privileged_auth_policy WHERE singleton),true)
    AND NOT tryumph_internal.admin_session_has_mfa()
$$;
REVOKE ALL ON FUNCTION public.privileged_mfa_required() FROM PUBLIC,anon,authenticated,service_role;
GRANT EXECUTE ON FUNCTION public.privileged_mfa_required() TO authenticated;
COMMIT;
