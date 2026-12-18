BEGIN;

-- Campaign draft editing uses guarded definer functions. Eligibility is a Founder HQ operation.
REVOKE UPDATE (admin_eligible,admin_note,updated_at) ON public.spotlight_campaigns FROM PUBLIC,anon,authenticated;
DROP POLICY spotlight_campaign_admin ON public.spotlight_campaigns;

COMMIT;
