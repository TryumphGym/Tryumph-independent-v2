BEGIN;

-- Keep the request independent of financial and safety records. Final
-- disposition requires a retention decision and a privileged cleanup workflow.
CREATE TABLE public.account_deletion_requests (
  account_id uuid PRIMARY KEY REFERENCES auth.users(id) ON DELETE CASCADE,
  requested_at timestamptz NOT NULL DEFAULT now()
);

ALTER TABLE public.account_deletion_requests ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.account_deletion_requests FROM PUBLIC, anon, authenticated;
GRANT SELECT ON public.account_deletion_requests TO authenticated;
GRANT SELECT, DELETE ON public.account_deletion_requests TO service_role;
CREATE POLICY account_deletion_owner_read ON public.account_deletion_requests
  FOR SELECT TO authenticated USING ((SELECT auth.uid()) = account_id);

CREATE FUNCTION public.request_account_deletion(p_account uuid, p_confirmation text)
RETURNS timestamptz LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE
  viewer uuid := auth.uid();
  receipt timestamptz;
BEGIN
  IF viewer IS NULL OR viewer IS DISTINCT FROM p_account
    OR p_confirmation IS DISTINCT FROM 'DELETE'
    OR NOT EXISTS (SELECT 1 FROM auth.users WHERE id = viewer)
  THEN
    RAISE EXCEPTION 'Account deletion confirmation required' USING ERRCODE = '42501';
  END IF;

  INSERT INTO public.account_deletion_requests(account_id) VALUES (viewer)
    ON CONFLICT (account_id) DO UPDATE SET account_id = EXCLUDED.account_id
    RETURNING requested_at INTO receipt;
  RETURN receipt;
END
$$;

REVOKE ALL ON FUNCTION public.request_account_deletion(uuid, text) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.request_account_deletion(uuid, text) TO authenticated;

COMMIT;
