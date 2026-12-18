BEGIN;

CREATE TABLE public.member_education_qualification_actions (
  request_id uuid PRIMARY KEY,
  actor_id uuid NOT NULL REFERENCES auth.users(id),
  subject_id uuid NOT NULL REFERENCES auth.users(id),
  qualification_kind text NOT NULL CHECK (qualification_kind IN ('author','reviewer')),
  qualification_id uuid NOT NULL,
  action text NOT NULL CHECK (action IN ('attest','revoke')),
  recorded_at timestamptz NOT NULL DEFAULT now()
);
ALTER TABLE public.member_education_qualification_actions ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.member_education_qualification_actions FROM PUBLIC,anon,authenticated,service_role;

CREATE FUNCTION public.read_education_qualification_desk(p_actor uuid,p_subject uuid)
RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path='' AS $$
BEGIN
  IF p_actor IS NULL OR NOT public.has_role(p_actor,'admin') OR NOT public.account_can_act(p_actor,false) THEN
    RAISE EXCEPTION 'Education qualification access required';
  END IF;
  RETURN (
    SELECT jsonb_build_object('name',p.name,'role',p.role,'records',(
      SELECT coalesce(jsonb_agg(to_jsonb(q) ORDER BY q."verifiedAt" DESC,q.id),'[]'::jsonb)
      FROM (
        SELECT id,'author' AS kind,scope,verified_at AS "verifiedAt",expires_at AS "expiresAt",revoked_at AS "revokedAt"
        FROM public.member_education_author_qualifications WHERE trainer_id=p_subject
        UNION ALL
        SELECT id,'reviewer',review_scope,verified_at,expires_at,revoked_at
        FROM public.member_education_qualifications WHERE reviewer_id=p_subject
        ORDER BY "verifiedAt" DESC,id LIMIT 50
      ) q
    ))
    FROM public.profiles p WHERE p.id=p_subject
  );
END
$$;

CREATE FUNCTION public.manage_education_qualification(
  p_actor uuid,p_subject uuid,p_kind text,p_action text,p_request uuid,
  p_qualification uuid,p_scope text,p_reference text,p_expires timestamptz
) RETURNS uuid LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
DECLARE prior public.member_education_qualification_actions%ROWTYPE;
DECLARE result uuid;
BEGIN
  IF p_actor IS NULL OR p_subject IS NULL OR p_actor=p_subject
    OR NOT public.has_role(p_actor,'admin') OR NOT public.account_can_act(p_actor,false)
    OR p_request IS NULL OR p_kind IS NULL OR p_kind NOT IN ('author','reviewer')
    OR p_action IS NULL OR p_action NOT IN ('attest','revoke')
  THEN RAISE EXCEPTION 'An independent education qualification administrator is required'; END IF;
  PERFORM pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended(p_request::text,0));
  SELECT * INTO prior FROM public.member_education_qualification_actions WHERE request_id=p_request;
  IF FOUND THEN
    IF prior.actor_id<>p_actor OR prior.subject_id<>p_subject OR prior.qualification_kind<>p_kind
      OR prior.action<>p_action OR (p_action='revoke' AND prior.qualification_id IS DISTINCT FROM p_qualification)
      OR (p_action='attest' AND NOT EXISTS (
        SELECT 1 FROM public.member_education_author_qualifications
        WHERE p_kind='author' AND id=prior.qualification_id AND scope=p_scope
          AND evidence_reference=trim(p_reference) AND expires_at=p_expires
        UNION ALL
        SELECT 1 FROM public.member_education_qualifications
        WHERE p_kind='reviewer' AND id=prior.qualification_id AND review_scope=p_scope
          AND evidence_reference=trim(p_reference) AND expires_at=p_expires
      ))
    THEN RAISE EXCEPTION 'Qualification request no longer matches'; END IF;
    RETURN prior.qualification_id;
  END IF;
  IF p_action='attest' THEN
    IF NOT public.account_can_act(p_subject,false) OR p_qualification IS NOT NULL
      OR p_scope IS NULL OR p_scope NOT IN ('fitness_education','clinical_education')
      OR p_reference IS NULL OR length(trim(p_reference)) NOT BETWEEN 1 AND 500
      OR p_expires IS NULL OR NOT isfinite(p_expires) OR p_expires<=now()
    THEN RAISE EXCEPTION 'Current independently verified evidence is required'; END IF;
    IF p_kind='author' THEN
      result:=public.attest_member_education_author(p_subject,p_scope,p_reference,p_expires);
    ELSE
      result:=public.attest_member_education_reviewer(p_subject,p_scope,p_reference,p_expires);
    END IF;
  ELSE
    IF p_kind='author' THEN
      SELECT id INTO result FROM public.member_education_author_qualifications
        WHERE id=p_qualification AND trainer_id=p_subject AND revoked_at IS NULL FOR UPDATE;
      IF FOUND THEN PERFORM public.revoke_member_education_author(result); END IF;
    ELSE
      SELECT id INTO result FROM public.member_education_qualifications
        WHERE id=p_qualification AND reviewer_id=p_subject AND revoked_at IS NULL FOR UPDATE;
      IF FOUND THEN PERFORM public.revoke_member_education_reviewer(result); END IF;
    END IF;
    IF result IS NULL THEN RAISE EXCEPTION 'Qualification is unavailable or already revoked'; END IF;
  END IF;
  INSERT INTO public.member_education_qualification_actions
    VALUES(p_request,p_actor,p_subject,p_kind,result,p_action,now());
  RETURN result;
END
$$;

REVOKE ALL ON FUNCTION public.read_education_qualification_desk(uuid,uuid),
  public.manage_education_qualification(uuid,uuid,text,text,uuid,uuid,text,text,timestamptz)
  FROM PUBLIC,anon,authenticated,service_role;
GRANT EXECUTE ON FUNCTION public.read_education_qualification_desk(uuid,uuid),
  public.manage_education_qualification(uuid,uuid,text,text,uuid,uuid,text,text,timestamptz) TO service_role;

COMMIT;
