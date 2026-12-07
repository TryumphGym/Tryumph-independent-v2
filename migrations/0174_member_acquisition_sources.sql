BEGIN;
-- Self-reported acquisition is optional and never affects access. No referrer
-- URL, ad identifier, trainer identity, free text, or contact details.
CREATE TABLE public.member_acquisition_sources (
 user_id uuid PRIMARY KEY REFERENCES auth.users(id) ON DELETE CASCADE,
 source text NOT NULL CHECK(source IN ('trainer','friend_family','social','search','community','other')),
 reported_at timestamptz NOT NULL DEFAULT now()
);
ALTER TABLE public.member_acquisition_sources ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.member_acquisition_sources FROM PUBLIC,anon,authenticated;
CREATE FUNCTION public.my_member_acquisition_source(p_owner uuid)
RETURNS text LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path='' AS $$
BEGIN
 IF p_owner IS NULL OR p_owner IS DISTINCT FROM auth.uid() OR NOT public.account_can_act(p_owner,false)
 OR NOT EXISTS(SELECT 1 FROM public.profiles p WHERE p.id=p_owner AND p.role='member')
 THEN RAISE EXCEPTION 'Member account required' USING ERRCODE='42501'; END IF;
 RETURN (SELECT s.source FROM public.member_acquisition_sources s WHERE s.user_id=p_owner);
END $$;
CREATE FUNCTION public.set_my_member_acquisition_source(p_owner uuid,p_source text)
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
BEGIN
 IF p_owner IS NULL OR p_owner IS DISTINCT FROM auth.uid() OR NOT public.account_can_act(p_owner,false)
 OR NOT EXISTS(SELECT 1 FROM public.profiles p WHERE p.id=p_owner AND p.role='member')
 THEN RAISE EXCEPTION 'Member account required' USING ERRCODE='42501'; END IF;
 IF p_source IS NULL OR p_source='' THEN DELETE FROM public.member_acquisition_sources WHERE user_id=p_owner; RETURN; END IF;
 IF p_source NOT IN ('trainer','friend_family','social','search','community','other') THEN RAISE EXCEPTION 'Unsupported acquisition category' USING ERRCODE='22023'; END IF;
 INSERT INTO public.member_acquisition_sources(user_id,source) VALUES(p_owner,p_source)
 ON CONFLICT(user_id) DO UPDATE SET source=excluded.source,reported_at=now();
END $$;
CREATE FUNCTION public.founder_member_acquisition_snapshot(p_today date)
RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path='' AS $$
BEGIN
 IF p_today IS NULL OR NOT isfinite(p_today) OR p_today>(now() AT TIME ZONE 'UTC')::date
 THEN RAISE EXCEPTION 'Valid reporting day required' USING ERRCODE='22023'; END IF;
 RETURN (
 WITH cohort AS (
 SELECT p.id,p.created_at signup_at,(p.created_at AT TIME ZONE 'UTC')::date signup_day,s.source
 FROM public.profiles p LEFT JOIN public.member_acquisition_sources s ON s.user_id=p.id
 WHERE p.role='member' AND (p.created_at AT TIME ZONE 'UTC')::date BETWEEN p_today-43 AND p_today-14
 AND NOT EXISTS(SELECT 1 FROM public.user_roles r WHERE r.user_id=p.id AND r.role='admin')
 ), actions AS (
 SELECT c.id,p.created_at action_at FROM cohort c JOIN public.creator_playbacks p ON p.user_id=c.id AND p.trainer_id<>c.id
 UNION ALL SELECT c.id,e.created_at FROM cohort c JOIN public.program_enrollments e ON e.user_id=c.id
 UNION ALL SELECT c.id,a.first_joined_at FROM cohort c JOIN public.live_room_access a ON a.user_id=c.id WHERE a.first_joined_at IS NOT NULL
 UNION ALL SELECT c.id,a.attended_at FROM cohort c JOIN public.subscriber_live_access a ON a.user_id=c.id WHERE a.attended_at IS NOT NULL
 UNION ALL SELECT c.id,a.delivered_at FROM cohort c JOIN public.private_session_access a ON a.member_id=c.id WHERE a.delivered_at IS NOT NULL
 ), stages AS (
 SELECT c.id,c.source,EXISTS(SELECT 1 FROM actions a WHERE a.id=c.id AND a.action_at>=c.signup_at AND a.action_at<((c.signup_day+7)::timestamp AT TIME ZONE 'UTC')) AS activated
 FROM cohort c
 ), totals AS (SELECT count(*) signups,count(*) FILTER(WHERE source IS NOT NULL) attributed FROM stages),
 grouped AS (
 SELECT source,count(*) signups,count(*) FILTER(WHERE activated) activated FROM stages WHERE source IS NOT NULL GROUP BY source
 )
 SELECT jsonb_build_object('cohortStart',p_today-43,'cohortEnd',p_today-14,
 'signups',CASE WHEN totals.signups>=10 THEN totals.signups ELSE NULL END,
 'attributed',CASE WHEN totals.signups>=10 AND totals.attributed>=10 AND totals.signups-totals.attributed>=10 THEN totals.attributed/10*10 ELSE NULL END,
 'rows',CASE WHEN totals.signups>=10 THEN coalesce((SELECT jsonb_agg(jsonb_build_object('source',g.source,'signups',g.signups/10*10,'activated',CASE WHEN g.activated>=10 AND g.signups-g.activated>=10 THEN g.activated/10*10 ELSE NULL END) ORDER BY g.source) FROM grouped g WHERE g.signups>=10),'[]'::jsonb) ELSE '[]'::jsonb END)
 FROM totals
 );
END $$;
REVOKE ALL ON FUNCTION public.my_member_acquisition_source(uuid),public.set_my_member_acquisition_source(uuid,text),public.founder_member_acquisition_snapshot(date) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.my_member_acquisition_source(uuid),public.set_my_member_acquisition_source(uuid,text) TO authenticated;
GRANT EXECUTE ON FUNCTION public.founder_member_acquisition_snapshot(date) TO service_role;
COMMIT;
