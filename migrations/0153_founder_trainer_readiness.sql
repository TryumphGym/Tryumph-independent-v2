BEGIN;
-- Current inventory, not a historical conversion funnel. No identity or private
-- member data leaves the database. The founder server checks the owner binding.
CREATE FUNCTION public.founder_trainer_readiness_snapshot()
RETURNS jsonb LANGUAGE sql STABLE SECURITY DEFINER SET search_path='' AS $$
 WITH trainers AS (
   SELECT p.id,p.created_at FROM public.profiles p
   WHERE p.role='trainer'
   AND NOT EXISTS(SELECT 1 FROM public.user_roles r WHERE r.user_id=p.id AND r.role='admin')
 ), stages AS (
   SELECT t.id,t.created_at,
     EXISTS(SELECT 1 FROM public.certifications c WHERE c.user_id=t.id) AS credential_record,
     EXISTS(SELECT 1 FROM public.certifications c WHERE c.user_id=t.id AND c.status='pending') AS pending_review,
     public.trainer_is_eligible(t.id,false) AS verified,
     EXISTS(SELECT 1 FROM public.account_activity_days d WHERE d.user_id=t.id
       AND d.created_at>=now()-interval '30 days' AND d.created_at<=now()) AS recent_visit,
     (EXISTS(SELECT 1 FROM public.public_workout_catalog w WHERE w.user_id=t.id)
       OR EXISTS(SELECT 1 FROM public.discoverable_programs p WHERE p.trainer_id=t.id)
       OR EXISTS(SELECT 1 FROM public.discoverable_lives l WHERE l.trainer_id=t.id AND l.session_type='scheduled'
         AND l.starts_at+l.minutes*interval '1 minute'>now())) AS listed
   FROM trainers t
 )
 SELECT jsonb_build_object(
   'registered',count(*),
   'registeredLast30Days',count(*) FILTER(WHERE created_at>=now()-interval '30 days' AND created_at<=now()),
   'credentialRecords',count(*) FILTER(WHERE credential_record),
   'pendingCredentialReview',count(*) FILTER(WHERE pending_review),
   'currentlyVerified',count(*) FILTER(WHERE verified),
   'verifiedWithListings',count(*) FILTER(WHERE verified AND listed),
   'verifiedRecentVisitors',count(*) FILTER(WHERE verified AND recent_visit),
   'verifiedListedRecentVisitors',count(*) FILTER(WHERE verified AND listed AND recent_visit)
 ) FROM stages
$$;
REVOKE ALL ON FUNCTION public.founder_trainer_readiness_snapshot() FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.founder_trainer_readiness_snapshot() TO service_role;
COMMIT;
