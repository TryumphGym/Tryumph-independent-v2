BEGIN;

-- Determine reminder eligibility independently of the browser and separate
-- from billing, seats and room grants.
CREATE FUNCTION tryumph_internal.live_reminder_eligible(p_user uuid,p_class public.live_sessions)
RETURNS boolean LANGUAGE sql STABLE SET search_path='' AS $$
  SELECT p_user IS NOT NULL AND p_user<>p_class.trainer_id
    AND p_class.status='scheduled' AND p_class.starts_at>now()
    AND public.account_can_act(p_user,false)
    AND public.live_class_chat_visible(p_user,p_class.trainer_id)
    AND NOT EXISTS(SELECT 1 FROM public.notification_preferences WHERE user_id=p_user AND NOT session_updates)
    AND (
      EXISTS(SELECT 1 FROM public.live_room_access a WHERE a.session_id=p_class.id
        AND a.user_id=p_user AND a.status IN ('pending','paid'))
      OR EXISTS(SELECT 1 FROM public.subscriber_live_access a WHERE a.session_id=p_class.id
        AND a.user_id=p_user AND a.paid_rebooked_at IS NULL AND a.hold_until>now()
        AND public.live_subscription_deadline(p_user,p_class.id)>p_class.starts_at)
    )
$$;
REVOKE ALL ON FUNCTION tryumph_internal.live_reminder_eligible(uuid,public.live_sessions)
  FROM PUBLIC,anon,authenticated,service_role;

CREATE OR REPLACE FUNCTION public.live_push_reminder_cutoff(p_user uuid,p_live text,p_fire timestamptz)
RETURNS timestamptz LANGUAGE sql STABLE SECURITY DEFINER SET search_path='' AS $$
  SELECT l.starts_at FROM public.live_sessions l
  WHERE l.id=CASE WHEN p_live ~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$' THEN p_live::uuid END
    AND p_fire=date_trunc('milliseconds',l.starts_at)-interval '10 minutes'
    AND tryumph_internal.live_reminder_eligible(p_user,l)
$$;

CREATE OR REPLACE FUNCTION public.generate_live_session_reminders()
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
DECLARE r record;
BEGIN
  FOR r IN
    WITH placed AS (
      SELECT a.user_id,a.session_id,false AS included FROM public.live_room_access a
      WHERE a.status IN ('pending','paid')
      UNION ALL
      SELECT a.user_id,a.session_id,true FROM public.subscriber_live_access a
      JOIN public.live_sessions s ON s.id=a.session_id
      WHERE a.paid_rebooked_at IS NULL AND a.hold_until>now()
        AND s.starts_at>now() AND s.starts_at<=now()+interval '10 minutes'
        AND public.live_subscription_deadline(a.user_id,a.session_id)>s.starts_at
    )
    SELECT p.user_id,s.id,s.title,s.price_cents,s.starts_at,bool_or(p.included) AS included
    FROM placed p JOIN public.live_sessions s ON s.id=p.session_id
    WHERE s.starts_at<=now()+interval '10 minutes'
      AND tryumph_internal.live_reminder_eligible(p.user_id,s)
    GROUP BY p.user_id,s.id
  LOOP
    PERFORM public.notify_account(r.user_id,
      'class-reminder:'||r.id||':'||extract(epoch FROM r.starts_at)::text,
      'session',r.title||CASE WHEN r.included THEN ' starts within 10 minutes. Included with your eligible membership.'
      WHEN r.price_cents=0 THEN ' starts within 10 minutes. Free community class; no payment or token required.'
      ELSE ' starts within 10 minutes. Reservation is free; a token is spent on verified entry.' END,
      '/live?classId='||r.id);

    IF EXISTS(SELECT 1 FROM public.push_subscriptions WHERE user_id=r.user_id) THEN
      INSERT INTO public.push_reminders(user_id,live_id,body,fire_at)
      VALUES(r.user_id,r.id::text,'A live class you reserved starts soon.',
        date_trunc('milliseconds',r.starts_at)-interval '10 minutes')
      ON CONFLICT (user_id,live_id,fire_at) DO NOTHING;
    END IF;
  END LOOP;
END $$;

CREATE FUNCTION public.my_live_reminder_classes(p_owner uuid)
RETURNS TABLE(id uuid,title text,starts_at timestamptz)
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path='' AS $$
BEGIN
  IF p_owner IS NULL OR p_owner IS DISTINCT FROM auth.uid() THEN
    RAISE EXCEPTION 'Expected reminder account required' USING ERRCODE='42501';
  END IF;
  RETURN QUERY
    SELECT l.id,l.title,l.starts_at FROM public.live_sessions l
    WHERE l.starts_at>now() AND l.starts_at<=now()+interval '1 day'
      AND tryumph_internal.live_reminder_eligible(p_owner,l)
    ORDER BY l.starts_at,l.id LIMIT 100;
END $$;

REVOKE ALL ON FUNCTION public.my_live_reminder_classes(uuid) FROM PUBLIC,anon,authenticated,service_role;
GRANT EXECUTE ON FUNCTION public.my_live_reminder_classes(uuid) TO authenticated;
REVOKE INSERT, UPDATE, DELETE ON public.push_reminders FROM PUBLIC, anon, authenticated;
COMMIT;
