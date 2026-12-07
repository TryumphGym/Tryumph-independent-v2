BEGIN;
-- Explicit per-plan opt-in. This uses the existing in-app inbox only.
CREATE TABLE public.member_calendar_reminders (
 member_id uuid NOT NULL,
 plan_id uuid NOT NULL,
 lead_minutes integer NOT NULL CHECK(lead_minutes IN (15,30,60)),
 PRIMARY KEY(member_id,plan_id),
 FOREIGN KEY(member_id,plan_id) REFERENCES public.member_calendar_plans(member_id,id) ON DELETE CASCADE
);
ALTER TABLE public.member_calendar_reminders ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.member_calendar_reminders FROM PUBLIC,anon,authenticated;

CREATE FUNCTION public.set_member_calendar_reminder(p_owner uuid,p_plan uuid,p_minutes integer)
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $reminder$
BEGIN
 IF p_owner IS NULL OR p_owner IS DISTINCT FROM auth.uid() OR p_minutes IS NULL OR p_minutes NOT IN (0,15,30,60)
 OR NOT public.account_can_act(p_owner,false)
 OR NOT EXISTS(SELECT 1 FROM public.profiles WHERE id=p_owner AND role='member')
 THEN RAISE EXCEPTION 'Member and valid reminder required' USING ERRCODE='42501'; END IF;
 IF p_minutes=0 THEN
   DELETE FROM public.member_calendar_reminders WHERE member_id=p_owner AND plan_id=p_plan;
   RETURN;
 END IF;
 PERFORM 1 FROM public.member_calendar_plans p WHERE p.member_id=p_owner AND p.id=p_plan AND p.starts_at>now() FOR UPDATE;
 IF NOT FOUND THEN RAISE EXCEPTION 'Own upcoming plan required' USING ERRCODE='42501'; END IF;
 INSERT INTO public.member_calendar_reminders(member_id,plan_id,lead_minutes) VALUES(p_owner,p_plan,p_minutes)
 ON CONFLICT(member_id,plan_id) DO UPDATE SET lead_minutes=excluded.lead_minutes;
END;
$reminder$;

CREATE FUNCTION public.list_member_calendar_reminders(p_owner uuid)
RETURNS TABLE(plan_id uuid,lead_minutes integer)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path='' AS $reminder$
 SELECT r.plan_id,r.lead_minutes FROM public.member_calendar_reminders r
 JOIN public.member_calendar_plans p ON p.member_id=r.member_id AND p.id=r.plan_id
 WHERE r.member_id=p_owner AND p_owner=auth.uid() AND public.account_can_act(p_owner,false) AND p.starts_at>now()
$reminder$;

CREATE FUNCTION public.queue_private_calendar_reminders(p_now timestamptz)
RETURNS integer LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $reminder$
DECLARE inserted integer;
BEGIN
 IF p_now IS NULL OR NOT isfinite(p_now) THEN RETURN 0; END IF;
 WITH candidates AS (
 SELECT r.member_id,r.plan_id,
 'calendar-plan:'||r.plan_id::text||':'||extract(epoch FROM p.starts_at)::text AS event_key,
 n.quiet_start,n.quiet_end,
 CASE WHEN n.quiet_timezone IS NOT NULL THEN
 extract(hour FROM p_now AT TIME ZONE n.quiet_timezone)::integer*60+
 extract(minute FROM p_now AT TIME ZONE n.quiet_timezone)::integer END AS local_minute
 FROM public.member_calendar_reminders r JOIN public.member_calendar_plans p ON p.member_id=r.member_id AND p.id=r.plan_id
 JOIN public.profiles a ON a.id=r.member_id AND a.role='member'
 LEFT JOIN public.notification_preferences n ON n.user_id=r.member_id
 WHERE p.starts_at>p_now AND p.starts_at<=p_now+make_interval(mins=>r.lead_minutes)
 AND public.account_can_act(r.member_id,false)
 ), due AS (
 SELECT c.member_id,c.plan_id,c.event_key FROM candidates c
 WHERE (c.quiet_start IS NULL OR NOT(CASE WHEN c.quiet_start<c.quiet_end
 THEN c.local_minute>=c.quiet_start AND c.local_minute<c.quiet_end
 ELSE c.local_minute>=c.quiet_start OR c.local_minute<c.quiet_end END))
 AND NOT EXISTS(SELECT 1 FROM public.account_notifications n WHERE n.user_id=c.member_id AND n.event_key=c.event_key)
 ORDER BY c.member_id,c.plan_id LIMIT 100
 )
 INSERT INTO public.account_notifications(user_id,event_key,category,body,href)
 SELECT member_id,event_key,'milestone','You have an upcoming personal fitness plan. Open your private calendar to review it.','/account'
 FROM due ON CONFLICT(user_id,event_key) DO NOTHING;
 GET DIAGNOSTICS inserted=ROW_COUNT;
 RETURN inserted;
END;
$reminder$;
CREATE OR REPLACE FUNCTION public.queue_optional_member_notices(p_now timestamptz DEFAULT now())
RETURNS integer LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $reminder$
BEGIN
 IF p_now IS NULL OR NOT isfinite(p_now) THEN RETURN 0; END IF;
 RETURN public.queue_optional_member_notices_before_partner(p_now)
 + public.queue_weekly_partner_checkins(p_now)
 + public.queue_private_calendar_reminders(p_now);
END;
$reminder$;
REVOKE ALL ON FUNCTION public.set_member_calendar_reminder(uuid,uuid,integer),public.list_member_calendar_reminders(uuid),public.queue_private_calendar_reminders(timestamptz),public.queue_optional_member_notices(timestamptz) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.set_member_calendar_reminder(uuid,uuid,integer),public.list_member_calendar_reminders(uuid) TO authenticated;
GRANT EXECUTE ON FUNCTION public.queue_optional_member_notices(timestamptz) TO service_role;
COMMIT;
