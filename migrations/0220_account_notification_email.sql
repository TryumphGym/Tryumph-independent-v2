BEGIN;

ALTER TABLE public.notification_preferences ADD COLUMN email_updates boolean NOT NULL DEFAULT false;

CREATE TABLE public.account_notification_email (
  notice_id uuid PRIMARY KEY REFERENCES public.account_notifications(id) ON DELETE CASCADE,
  expires_at timestamptz NOT NULL,
  next_attempt_at timestamptz NOT NULL DEFAULT now(),
  status text NOT NULL DEFAULT 'pending' CHECK (status IN ('pending','delivered','cancelled')),
  lease_token uuid,
  lease_until timestamptz,
  recipient_digest text
);
ALTER TABLE public.account_notification_email ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.account_notification_email FROM PUBLIC, anon, authenticated, service_role;
CREATE INDEX account_notification_email_due ON public.account_notification_email(next_attempt_at,notice_id) WHERE status='pending';

-- Dispatch only known event families. Copy neither the body nor user-provided
-- links into email. Preference changes are rechecked against the source row.
CREATE FUNCTION tryumph_internal.email_notice_kind(
  n public.account_notifications, p public.notification_preferences
) RETURNS text LANGUAGE sql STABLE SET search_path='' AS $$
  SELECT CASE WHEN p.email_updates THEN CASE
    WHEN n.category='session' AND n.event_key LIKE 'followed-trainer:%'
      AND p.session_updates AND p.followed_trainer_updates THEN 'trainer_update'
    WHEN n.category='session' AND n.event_key LIKE 'class-reminder:%'
      AND p.session_updates THEN 'class_reminder'
    WHEN n.category='session' AND split_part(n.event_key,':',1) IN
      ('class','reserved','deposit','balance','cancel','rescheduled','credential-hold','refund-confirmed','included-live-refund')
      AND p.session_updates THEN 'booking'
    WHEN n.category='credential' AND split_part(n.event_key,':',1) IN ('credential','credential-hold')
      AND p.credential_updates THEN 'credential'
    WHEN n.category='poll' AND n.event_key LIKE 'trybe-poll:%' AND p.poll_updates THEN 'trybe_update'
    WHEN n.category='milestone' AND n.event_key LIKE 'progress:%' AND p.weekly_progress_summary THEN 'progress'
    WHEN n.category='milestone' AND n.event_key LIKE 'motivation:%' AND p.weekly_motivation THEN 'motivation'
    WHEN n.category='milestone' AND n.event_key LIKE 'partner-checkin:%' AND p.weekly_partner_checkin THEN 'partner_checkin'
    WHEN n.category='business' AND n.event_key NOT LIKE 'subscriber-live:%' AND p.creator_updates THEN 'creator_update'
  END END
$$;

CREATE FUNCTION tryumph_internal.email_reminder_deadline(n public.account_notifications)
RETURNS timestamptz LANGUAGE sql STABLE SECURITY DEFINER SET search_path='' AS $$
  SELECT s.starts_at FROM public.live_sessions s
  WHERE n.event_key = 'class-reminder:'||s.id||':'||extract(epoch FROM s.starts_at)::text
    AND s.id = CASE WHEN split_part(n.event_key,':',2) ~ '^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$'
      THEN split_part(n.event_key,':',2)::uuid END
    AND tryumph_internal.live_reminder_eligible(n.user_id,s)
$$;

CREATE FUNCTION tryumph_internal.enqueue_account_notification_email()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
DECLARE kind text; cutoff timestamptz;
BEGIN
  SELECT tryumph_internal.email_notice_kind(NEW,p) INTO kind
    FROM public.notification_preferences p WHERE p.user_id=NEW.user_id;
  IF kind IS NULL THEN RETURN NEW; END IF;
  -- The retry window is shorter than the provider's idempotency window.
  cutoff := NEW.created_at + interval '12 hours';
  IF kind='class_reminder' THEN cutoff := tryumph_internal.email_reminder_deadline(NEW); END IF;
  IF cutoff>now() THEN
    INSERT INTO public.account_notification_email(notice_id,expires_at) VALUES(NEW.id,cutoff)
      ON CONFLICT DO NOTHING;
  END IF;
  RETURN NEW;
END
$$;
CREATE TRIGGER enqueue_account_notification_email AFTER INSERT ON public.account_notifications
  FOR EACH ROW EXECUTE FUNCTION tryumph_internal.enqueue_account_notification_email();

CREATE FUNCTION tryumph_internal.cancel_opted_out_account_email()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
BEGIN
  UPDATE public.account_notification_email q SET status='cancelled',lease_token=NULL,lease_until=NULL
  FROM public.account_notifications n WHERE n.id=q.notice_id AND n.user_id=NEW.user_id
    AND q.status='pending' AND tryumph_internal.email_notice_kind(n,NEW) IS NULL;
  RETURN NEW;
END
$$;
CREATE TRIGGER cancel_opted_out_account_email AFTER UPDATE ON public.notification_preferences
  FOR EACH ROW EXECUTE FUNCTION tryumph_internal.cancel_opted_out_account_email();

CREATE FUNCTION public.claim_account_notification_email()
RETURNS TABLE(notice_id uuid,lease_token uuid)
LANGUAGE sql VOLATILE SECURITY DEFINER SET search_path='' AS $$
  WITH next AS (
    SELECT q.notice_id FROM public.account_notification_email q WHERE q.status='pending'
      AND q.expires_at>now() AND q.next_attempt_at<=now()
      AND (q.lease_until IS NULL OR q.lease_until<=now())
    ORDER BY q.next_attempt_at,q.notice_id LIMIT 16 FOR UPDATE SKIP LOCKED
  )
  UPDATE public.account_notification_email q SET lease_token=gen_random_uuid(), lease_until=now()+interval '2 minutes'
  FROM next WHERE q.notice_id=next.notice_id RETURNING q.notice_id,q.lease_token
$$;

CREATE FUNCTION public.prepare_account_notification_email(p_notice uuid,p_lease uuid)
RETURNS TABLE(recipient text,kind text,quiet_start integer,quiet_end integer,quiet_timezone text)
LANGUAGE sql VOLATILE SECURITY DEFINER SET search_path='' AS $$
  WITH eligible AS (
    SELECT a.email, t.kind, p.quiet_start, p.quiet_end, p.quiet_timezone
    FROM public.account_notifications n
    JOIN auth.users a ON a.id=n.user_id AND a.email IS NOT NULL AND a.email_confirmed_at IS NOT NULL AND NOT a.is_anonymous
    JOIN public.notification_preferences p ON p.user_id=n.user_id
    CROSS JOIN LATERAL (SELECT tryumph_internal.email_notice_kind(n,p) AS kind) t
    WHERE n.id=p_notice AND public.account_can_act(n.user_id,false) AND t.kind IS NOT NULL
      AND (t.kind<>'class_reminder' OR tryumph_internal.email_reminder_deadline(n)>now())
  )
  UPDATE public.account_notification_email q SET recipient_digest=md5(e.email)
  FROM eligible e WHERE q.notice_id=p_notice AND q.status='pending'
    AND q.lease_token=p_lease AND q.lease_until>now() AND q.expires_at>now()
    AND (q.recipient_digest IS NULL OR q.recipient_digest=md5(e.email))
  RETURNING e.email,e.kind,e.quiet_start::integer,e.quiet_end::integer,e.quiet_timezone
$$;

CREATE FUNCTION public.finish_account_notification_email(p_notice uuid,p_lease uuid,p_outcome text)
RETURNS boolean LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
BEGIN
  IF p_outcome IS NULL OR p_outcome NOT IN ('delivered','cancelled','retry','quiet')
    THEN RAISE EXCEPTION 'Unknown email delivery outcome'; END IF;
  UPDATE public.account_notification_email SET
    status=CASE WHEN p_outcome IN ('retry','quiet') THEN 'pending' ELSE p_outcome END,
    next_attempt_at=now()+CASE WHEN p_outcome='quiet' THEN interval '15 minutes' ELSE interval '5 minutes' END,
    lease_token=NULL,lease_until=NULL
  WHERE notice_id=p_notice AND status='pending' AND lease_token=p_lease AND lease_until>now();
  RETURN FOUND;
END
$$;

REVOKE ALL ON FUNCTION tryumph_internal.email_notice_kind(public.account_notifications,public.notification_preferences),
  tryumph_internal.email_reminder_deadline(public.account_notifications),
  tryumph_internal.enqueue_account_notification_email(),tryumph_internal.cancel_opted_out_account_email(),
  public.claim_account_notification_email(),public.prepare_account_notification_email(uuid,uuid),
  public.finish_account_notification_email(uuid,uuid,text) FROM PUBLIC,anon,authenticated,service_role;
GRANT EXECUTE ON FUNCTION public.claim_account_notification_email(),
  public.prepare_account_notification_email(uuid,uuid),public.finish_account_notification_email(uuid,uuid,text)
  TO service_role;

COMMIT;
