BEGIN;

-- Package controls run through the server owner boundary. They remain nonfinancial.
REVOKE UPDATE ON public.spotlight_packages FROM PUBLIC,anon,authenticated;
DROP POLICY spotlight_packages_admin ON public.spotlight_packages;

COMMIT;
