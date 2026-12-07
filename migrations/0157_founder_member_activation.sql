BEGIN;
-- Mature signup cohorts, using existing recorded product actions. No new
-- tracking identifiers, private fitness records, or provider calls.
CREATE FUNCTION public.founder_member_activation_snapshot(p_today date)
RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path='' AS $activation$
BEGIN
 IF p_today IS NULL OR NOT isfinite(p_today) OR p_today>(now() AT TIME ZONE 'UTC')::date
 THEN RAISE EXCEPTION 'Valid reporting day required' USING ERRCODE='22023'; END IF;
 RETURN (
 WITH cohort AS (
 SELECT p.id,p.created_at AS signup_at,(p.created_at AT TIME ZONE 'UTC')::date AS signup_day
 FROM public.profiles p WHERE p.role='member'
 AND (p.created_at AT TIME ZONE 'UTC')::date BETWEEN p_today-43 AND p_today-14
 AND NOT EXISTS(SELECT 1 FROM public.user_roles r WHERE r.user_id=p.id AND r.role='admin')
 ), actions AS (
 SELECT c.id,p.created_at AS action_at FROM cohort c JOIN public.creator_playbacks p ON p.user_id=c.id AND p.trainer_id<>c.id
 UNION ALL SELECT c.id,e.created_at FROM cohort c JOIN public.program_enrollments e ON e.user_id=c.id
 UNION ALL SELECT c.id,a.first_joined_at FROM cohort c JOIN public.live_room_access a ON a.user_id=c.id WHERE a.first_joined_at IS NOT NULL
 UNION ALL SELECT c.id,a.attended_at FROM cohort c JOIN public.subscriber_live_access a ON a.user_id=c.id WHERE a.attended_at IS NOT NULL
 UNION ALL SELECT c.id,a.delivered_at FROM cohort c JOIN public.private_session_access a ON a.member_id=c.id WHERE a.delivered_at IS NOT NULL
 ), first_actions AS (
 SELECT c.id,c.signup_at,c.signup_day,min(a.action_at) FILTER(WHERE a.action_at>=c.signup_at AND a.action_at<((c.signup_day+7)::timestamp AT TIME ZONE 'UTC')) AS first_action,
 coalesce(bool_or(a.action_at>=((c.signup_day+7)::timestamp AT TIME ZONE 'UTC') AND a.action_at<((c.signup_day+14)::timestamp AT TIME ZONE 'UTC')),false) AS returned
 FROM cohort c LEFT JOIN actions a ON a.id=c.id GROUP BY c.id,c.signup_at,c.signup_day
 ), stages AS (
 SELECT f.*,EXISTS(SELECT 1 FROM public.account_activity_days d WHERE d.user_id=f.id AND d.created_at>=f.signup_at AND d.created_at<=f.first_action) AS visited_before_action
 FROM first_actions f
 ), totals AS (
 SELECT count(*) AS signups,count(*) FILTER(WHERE first_action IS NOT NULL) AS activated,
 count(*) FILTER(WHERE first_action IS NOT NULL AND returned) AS returned,
 count(*) FILTER(WHERE first_action IS NOT NULL AND visited_before_action) AS visited_then_activated FROM stages
 )
 SELECT jsonb_build_object('cohortStart',p_today-43,'cohortEnd',p_today-14,
 'cohort',CASE WHEN signups>=10 THEN jsonb_build_object('signups',signups,'activated',activated,
 'returned',CASE WHEN activated>=10 THEN returned END,'visitedThenActivated',visited_then_activated) END)
 FROM totals
 );
END;
$activation$;
REVOKE ALL ON FUNCTION public.founder_member_activation_snapshot(date) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.founder_member_activation_snapshot(date) TO service_role;
COMMIT;
