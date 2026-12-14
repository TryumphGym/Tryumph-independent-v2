BEGIN;

-- A completion attestation is private journal data. It is separate from the
-- signed attendance and billing ledgers and never changes either one.
CREATE TABLE public.member_live_completion_marks (
  member_id uuid NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  session_id uuid NOT NULL REFERENCES public.live_sessions(id) ON DELETE CASCADE,
  completed_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (member_id, session_id)
);
ALTER TABLE public.member_live_completion_marks ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.member_live_completion_marks FROM PUBLIC, anon, authenticated, service_role;

CREATE FUNCTION tryumph_internal.member_live_activity_access(p_member uuid)
RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path='' AS $$
  SELECT p_member IS NOT NULL AND p_member = auth.uid()
    AND public.account_can_act(p_member,false)
    AND EXISTS (SELECT 1 FROM public.profiles p WHERE p.id=p_member AND p.role='member')
$$;

CREATE FUNCTION tryumph_internal.member_attended_live(p_member uuid,p_session uuid)
RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path='' AS $$
  SELECT EXISTS (
    SELECT 1 FROM public.live_room_access a WHERE a.user_id=p_member AND a.session_id=p_session
      AND a.first_joined_at<=now()
    UNION ALL
    SELECT 1 FROM public.subscriber_live_access a WHERE a.user_id=p_member AND a.session_id=p_session
      AND a.attended_at<=now()
  )
$$;

CREATE FUNCTION public.my_live_completion_choices(p_owner uuid,p_before timestamptz DEFAULT NULL,p_before_id uuid DEFAULT NULL)
RETURNS TABLE(session_id uuid,title text,starts_at timestamptz,completed_at timestamptz)
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path='' AS $$
BEGIN
  IF NOT coalesce(tryumph_internal.member_live_activity_access(p_owner),false)
    THEN RAISE EXCEPTION 'Member account required' USING ERRCODE='42501'; END IF;
  IF (p_before IS NULL)<>(p_before_id IS NULL) OR
    (p_before IS NOT NULL AND (NOT isfinite(p_before) OR p_before>now()))
    THEN RAISE EXCEPTION 'Invalid history cursor' USING ERRCODE='22023'; END IF;
  RETURN QUERY
    WITH attended AS (
      SELECT a.session_id FROM public.live_room_access a WHERE a.user_id=p_owner AND a.first_joined_at<=now()
      UNION SELECT a.session_id FROM public.subscriber_live_access a WHERE a.user_id=p_owner AND a.attended_at<=now()
      UNION SELECT m.session_id FROM public.member_live_completion_marks m WHERE m.member_id=p_owner
    )
    SELECT s.id,s.title,s.starts_at,m.completed_at FROM attended a JOIN public.live_sessions s ON s.id=a.session_id
    LEFT JOIN public.member_live_completion_marks m ON m.member_id=p_owner AND m.session_id=s.id
    WHERE s.status='ended' AND s.starts_at<=now() AND s.trainer_id<>p_owner
      AND (p_before IS NULL OR (s.starts_at,s.id)<(p_before,p_before_id))
    ORDER BY s.starts_at DESC,s.id DESC LIMIT 21;
END
$$;

CREATE FUNCTION public.set_my_live_completion(p_owner uuid,p_session uuid,p_complete boolean)
RETURNS timestamptz LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
DECLARE marked_at timestamptz;
BEGIN
  IF NOT coalesce(tryumph_internal.member_live_activity_access(p_owner),false)
    THEN RAISE EXCEPTION 'Member account required' USING ERRCODE='42501'; END IF;
  IF p_session IS NULL OR p_complete IS NULL
    THEN RAISE EXCEPTION 'Invalid completion mark' USING ERRCODE='22023'; END IF;
  -- Serialize a mark and its withdrawal without locking billing rows.
  PERFORM pg_advisory_xact_lock(hashtextextended('private-live-completion:'||p_owner::text||':'||p_session::text,0));
  IF NOT p_complete THEN
    DELETE FROM public.member_live_completion_marks WHERE member_id=p_owner AND session_id=p_session;
    RETURN NULL;
  END IF;
  IF NOT EXISTS(SELECT 1 FROM public.live_sessions s WHERE s.id=p_session AND s.status='ended'
    AND s.starts_at<=now() AND s.trainer_id<>p_owner)
    OR NOT tryumph_internal.member_attended_live(p_owner,p_session)
    THEN RAISE EXCEPTION 'A closed class with a recorded entry is required' USING ERRCODE='42501'; END IF;
  INSERT INTO public.member_live_completion_marks(member_id,session_id)
    VALUES(p_owner,p_session) ON CONFLICT DO NOTHING;
  SELECT completed_at INTO marked_at FROM public.member_live_completion_marks
    WHERE member_id=p_owner AND session_id=p_session;
  RETURN marked_at;
END
$$;

ALTER FUNCTION public.export_my_account_records(uuid,text,uuid) RENAME TO export_my_account_records_v210;
REVOKE ALL ON FUNCTION public.export_my_account_records_v210(uuid,text,uuid) FROM PUBLIC, anon, authenticated, service_role;

CREATE FUNCTION public.export_my_account_records(p_account uuid,p_section text,p_after uuid DEFAULT NULL)
RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path='' AS $$
DECLARE result jsonb;
BEGIN
  IF p_section IS DISTINCT FROM 'live_completion_marks' THEN
    RETURN public.export_my_account_records_v210(p_account,p_section,p_after);
  END IF;
  IF p_account IS NULL OR p_account IS DISTINCT FROM auth.uid()
    OR coalesce(nullif(current_setting('request.jwt.claims',true),'')::jsonb->>'is_anonymous','false')='true'
    OR NOT EXISTS(SELECT 1 FROM public.profiles p WHERE p.id=p_account AND p.role='member')
    THEN RAISE EXCEPTION 'Member account required' USING ERRCODE='42501'; END IF;
  WITH entries AS MATERIALIZED (
    SELECT session_id,jsonb_build_object('session_id',session_id,'completed_at',completed_at) AS record
    FROM public.member_live_completion_marks WHERE member_id=p_account AND (p_after IS NULL OR session_id>p_after)
    ORDER BY session_id LIMIT 101
  ), page AS (SELECT session_id,record FROM entries ORDER BY session_id LIMIT 100)
  SELECT jsonb_build_object('section',p_section,
    'records',coalesce((SELECT jsonb_agg(record ORDER BY session_id) FROM page),'[]'::jsonb),
    'next_cursor',CASE WHEN (SELECT count(*) FROM entries)>100 THEN (SELECT session_id FROM page ORDER BY session_id DESC LIMIT 1) END)
  INTO result;
  RETURN result;
END
$$;

REVOKE ALL ON FUNCTION tryumph_internal.member_live_activity_access(uuid),
  tryumph_internal.member_attended_live(uuid,uuid),public.my_live_completion_choices(uuid,timestamptz,uuid),
  public.set_my_live_completion(uuid,uuid,boolean),public.export_my_account_records(uuid,text,uuid)
  FROM PUBLIC, anon, authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.my_live_completion_choices(uuid,timestamptz,uuid),
  public.set_my_live_completion(uuid,uuid,boolean),public.export_my_account_records(uuid,text,uuid)
  TO authenticated;
COMMIT;
