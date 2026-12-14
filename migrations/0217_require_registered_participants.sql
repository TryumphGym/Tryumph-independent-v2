BEGIN;

-- Supabase anonymous sessions can carry a signed user ID. Account-bound
-- actions still require an actual registered account.
CREATE OR REPLACE FUNCTION public.account_can_act(p_id uuid,p_content boolean DEFAULT true)
RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path='' AS $$
  SELECT NOT (
    p_id IS NOT NULL AND p_id IS NOT DISTINCT FROM auth.uid()
      AND coalesce(nullif(current_setting('request.jwt.claims',true),'')::jsonb->>'is_anonymous','false')='true'
  ) AND NOT EXISTS (
    SELECT 1 FROM public.account_restrictions
    WHERE user_id=p_id AND active AND (p_content OR scope='suspended')
  )
$$;
COMMIT;
