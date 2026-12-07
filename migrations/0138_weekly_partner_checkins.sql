BEGIN;
ALTER TABLE public.notification_preferences
  ADD COLUMN weekly_partner_checkin boolean NOT NULL DEFAULT false;

CREATE FUNCTION public.queue_weekly_partner_checkins(p_now timestamptz)
RETURNS integer LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE
  local_time timestamp := p_now AT TIME ZONE 'America/Chicago';
  event_id text := 'partner-checkin:' || date_trunc('week',local_time)::date::text;
  inserted integer;
BEGIN
  IF p_now IS NULL OR NOT isfinite(p_now) OR extract(isodow FROM local_time) NOT IN (3,4,5)
    OR local_time::time < TIME '10:00' THEN RETURN 0; END IF;
  WITH candidates AS (
    SELECT p.user_id,
      p.quiet_start,p.quiet_end,
      CASE WHEN p.quiet_timezone IS NOT NULL THEN
        extract(hour FROM p_now AT TIME ZONE p.quiet_timezone)::integer * 60
        + extract(minute FROM p_now AT TIME ZONE p.quiet_timezone)::integer
      END AS minute_of_day
    FROM public.notification_preferences p JOIN public.profiles a ON a.id=p.user_id AND a.role='member'
    WHERE p.weekly_partner_checkin AND public.account_can_act(p.user_id,false)
      AND EXISTS (
        SELECT 1 FROM public.friendships f JOIN public.friendships r
          ON r.user_id=f.friend_id AND r.friend_id=f.user_id AND r.partner
        JOIN public.profiles other ON other.id=f.friend_id AND other.role='member'
        WHERE f.user_id=p.user_id AND f.partner AND public.account_can_act(f.friend_id,false)
        AND NOT EXISTS (SELECT 1 FROM public.message_controls c WHERE c.blocked AND
          ((c.user_id=f.user_id AND c.other_id=f.friend_id) OR (c.user_id=f.friend_id AND c.other_id=f.user_id)))
      )
      AND NOT EXISTS (SELECT 1 FROM public.account_notifications n WHERE n.user_id=p.user_id AND n.event_key=event_id)
  ), eligible AS (
    SELECT user_id FROM candidates WHERE quiet_start IS NULL OR NOT (
      CASE WHEN quiet_start < quiet_end THEN minute_of_day >= quiet_start AND minute_of_day < quiet_end
      ELSE minute_of_day >= quiet_start OR minute_of_day < quiet_end END
    ) ORDER BY user_id LIMIT 100
  )
  INSERT INTO public.account_notifications(user_id,event_key,category,body,href)
  SELECT user_id,event_id,'milestone','Want to check in with an accountability partner? Share only what feels comfortable.','/trybes#trybe-messages'
  FROM eligible ON CONFLICT (user_id,event_key) DO NOTHING;
  GET DIAGNOSTICS inserted = ROW_COUNT;
  RETURN inserted;
END;
$$;
-- Preserve existing optional notice behavior and its maintenance entry point.
ALTER FUNCTION public.queue_optional_member_notices(timestamptz) RENAME TO queue_optional_member_notices_before_partner;
REVOKE ALL ON FUNCTION public.queue_optional_member_notices_before_partner(timestamptz) FROM PUBLIC,anon,authenticated,service_role;
CREATE FUNCTION public.queue_optional_member_notices(p_now timestamptz DEFAULT now())
RETURNS integer LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE existing_count integer;
BEGIN
  existing_count := public.queue_optional_member_notices_before_partner(p_now);
  RETURN existing_count + public.queue_weekly_partner_checkins(p_now);
END;
$$;
REVOKE ALL ON FUNCTION public.queue_optional_member_notices(timestamptz),public.queue_weekly_partner_checkins(timestamptz) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.queue_optional_member_notices(timestamptz) TO service_role;
COMMIT;
