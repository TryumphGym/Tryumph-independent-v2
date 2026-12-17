BEGIN;

-- Authorship is separately attested. An existing reviewer does not inherit it.
CREATE TABLE public.member_education_author_qualifications (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  trainer_id uuid NOT NULL REFERENCES auth.users(id),
  scope text NOT NULL CHECK (scope IN ('fitness_education','clinical_education')),
  evidence_reference text NOT NULL CHECK (length(trim(evidence_reference)) BETWEEN 1 AND 500),
  verified_at timestamptz NOT NULL DEFAULT now(),
  expires_at timestamptz NOT NULL CHECK (isfinite(expires_at) AND expires_at > verified_at),
  revoked_at timestamptz
);
ALTER TABLE public.member_education_author_qualifications ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.member_education_author_qualifications FROM PUBLIC, anon, authenticated, service_role;
CREATE INDEX member_education_author_scope_idx
  ON public.member_education_author_qualifications(trainer_id, scope, expires_at) WHERE revoked_at IS NULL;
ALTER TABLE public.member_education_articles ADD COLUMN author_qualification_id uuid
  REFERENCES public.member_education_author_qualifications(id);

CREATE FUNCTION public.attest_member_education_author(p_trainer uuid,p_scope text,p_reference text,p_expires timestamptz)
RETURNS uuid LANGUAGE plpgsql SECURITY DEFINER SET search_path=public,pg_temp AS $$
DECLARE qualification uuid;
BEGIN
  IF NOT EXISTS(SELECT 1 FROM public.profiles WHERE id=p_trainer AND role='trainer')
  THEN RAISE EXCEPTION 'A trainer account is required'; END IF;
  INSERT INTO public.member_education_author_qualifications(trainer_id,scope,evidence_reference,expires_at)
    VALUES(p_trainer,p_scope,trim(p_reference),p_expires) RETURNING id INTO qualification;
  RETURN qualification;
END
$$;

CREATE FUNCTION public.revoke_member_education_author(p_qualification uuid)
RETURNS void LANGUAGE sql SECURITY DEFINER SET search_path=public,pg_temp AS $$
  UPDATE public.member_education_author_qualifications SET revoked_at=coalesce(revoked_at,now())
  WHERE id=p_qualification
$$;

REVOKE ALL ON FUNCTION public.attest_member_education_author(uuid,text,text,timestamptz),
  public.revoke_member_education_author(uuid) FROM PUBLIC,anon,authenticated,service_role;
GRANT EXECUTE ON FUNCTION public.attest_member_education_author(uuid,text,text,timestamptz),
  public.revoke_member_education_author(uuid) TO service_role;

CREATE OR REPLACE FUNCTION public.save_member_education_draft(p_id uuid,p_topic text,p_scope text,p_title text,p_body text,p_sources text[],p_submit boolean)
RETURNS uuid LANGUAGE plpgsql SECURITY DEFINER SET search_path=public,pg_temp AS $$
DECLARE author uuid := auth.uid();
DECLARE next_state text := CASE WHEN p_submit THEN 'in_review' ELSE 'draft' END;
DECLARE item uuid;
DECLARE author_qualification uuid;
BEGIN
  IF EXISTS(SELECT 1 FROM public.profiles WHERE id=author AND role='trainer') THEN
    SELECT q.id INTO author_qualification FROM public.member_education_author_qualifications q
    WHERE q.trainer_id=author AND q.scope=p_scope AND q.revoked_at IS NULL
      AND q.verified_at<=now() AND q.expires_at>now()
    ORDER BY q.expires_at DESC,q.id LIMIT 1 FOR SHARE;
  END IF;
  IF (author_qualification IS NULL AND (NOT has_role(author,'admin')
       OR EXISTS(SELECT 1 FROM public.profiles WHERE id=author AND role='trainer')))
    OR author IS NULL OR NOT account_can_act(author) OR p_submit IS NULL
    OR EXISTS(SELECT 1 FROM unnest(p_sources) url
      WHERE url IS NULL OR length(url)>500 OR strpos(url,chr(92))>0
        OR url !~ '^https://[A-Za-z0-9.-]+(:[0-9]+)?([/?#][^[:space:]]*)?$')
  THEN RAISE EXCEPTION 'An editor or appropriately qualified trainer and valid HTTPS evidence links are required'; END IF;
  IF p_id IS NULL THEN
    INSERT INTO member_education_articles(author_id,topic,review_scope,title,body,sources,state,author_qualification_id)
      VALUES(author,p_topic,p_scope,trim(p_title),trim(p_body),p_sources,next_state,author_qualification) RETURNING id INTO item;
  ELSE
    UPDATE member_education_articles SET
      topic=p_topic,review_scope=p_scope,title=trim(p_title),body=trim(p_body),sources=p_sources,state=next_state,author_qualification_id=author_qualification,
      reviewer_id=NULL,qualification_id=NULL,reviewed_at=NULL,review_note='',updated_at=now(),revision=gen_random_uuid()
      WHERE id=p_id AND author_id=author AND state NOT IN ('published','withdrawn') RETURNING id INTO item;
  END IF;
  IF item IS NULL THEN RAISE EXCEPTION 'Only the author may revise an unpublished item'; END IF;
  RETURN item;
END
$$;

CREATE OR REPLACE FUNCTION public.set_member_education_publication(p_id uuid,p_revision uuid,p_publish boolean)
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path=public,pg_temp AS $$
DECLARE publisher uuid := auth.uid();
DECLARE article member_education_articles%ROWTYPE;
BEGIN
  IF NOT has_role(publisher,'admin') OR NOT account_can_act(publisher) OR p_publish IS NULL THEN
    RAISE EXCEPTION 'Editor access required';
  END IF;
  SELECT * INTO article FROM member_education_articles WHERE id=p_id FOR UPDATE;
  IF NOT FOUND OR article.revision IS DISTINCT FROM p_revision
  THEN RAISE EXCEPTION 'The educational item revision changed'; END IF;
  IF p_publish THEN
    IF article.state<>'approved' OR publisher=article.reviewer_id OR NOT EXISTS(
      SELECT 1 FROM member_education_qualifications q
      WHERE q.id=article.qualification_id AND q.reviewer_id=article.reviewer_id
        AND q.review_scope=article.review_scope AND q.revoked_at IS NULL
        AND article.reviewed_at>=q.verified_at AND article.reviewed_at<q.expires_at AND q.expires_at>now()
      FOR SHARE
    ) OR NOT account_can_act(article.reviewer_id)
    THEN RAISE EXCEPTION 'Current qualified approval and separate editor required'; END IF;
    IF article.author_qualification_id IS NOT NULL AND (
      publisher=article.author_id OR NOT EXISTS(
        SELECT 1 FROM public.member_education_author_qualifications q
        JOIN public.profiles p ON p.id=q.trainer_id AND p.role='trainer'
        WHERE q.id=article.author_qualification_id AND q.trainer_id=article.author_id
          AND q.scope=article.review_scope AND q.revoked_at IS NULL
          AND q.verified_at<=article.updated_at AND q.expires_at>now()
        FOR SHARE OF q
      ) OR NOT account_can_act(article.author_id)
    ) THEN RAISE EXCEPTION 'Current trainer authorship qualification and separate publication authorization required'; END IF;
    UPDATE member_education_articles SET state='published',published_by=publisher,
      published_at=now(),updated_at=now() WHERE id=p_id;
  ELSE
    UPDATE member_education_articles SET state='withdrawn',updated_at=now()
      WHERE id=p_id AND state='published';
    IF NOT FOUND THEN RAISE EXCEPTION 'Only published items may be withdrawn'; END IF;
  END IF;
  INSERT INTO member_education_audit(article_id,revision,actor_id,decision,qualification_id)
  VALUES(p_id,article.revision,publisher,CASE WHEN p_publish THEN 'published' ELSE 'withdrawn' END,article.qualification_id);
END
$$;

CREATE OR REPLACE FUNCTION public.read_member_education(p_topic text)
RETURNS TABLE(id uuid,title text,body text,sources text[],published_at timestamptz)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path=public,pg_temp AS $$
  SELECT a.id,a.title,a.body,a.sources,a.published_at
  FROM member_education_articles a JOIN member_education_qualifications q ON q.id=a.qualification_id
  WHERE auth.uid() IS NOT NULL AND account_can_act(auth.uid(),false)
    AND EXISTS(SELECT 1 FROM profiles WHERE profiles.id=auth.uid() AND role='member')
    AND (a.author_qualification_id IS NULL OR EXISTS(
      SELECT 1 FROM public.member_education_author_qualifications author_q
      WHERE author_q.id=a.author_qualification_id AND author_q.revoked_at IS NULL
        AND author_q.trainer_id=a.author_id AND author_q.scope=a.review_scope
    ))
    AND a.topic=p_topic AND a.state='published' AND q.revoked_at IS NULL
    AND q.reviewer_id=a.reviewer_id AND q.review_scope=a.review_scope
    AND a.reviewed_at>=q.verified_at AND a.reviewed_at<q.expires_at
  ORDER BY a.published_at DESC,a.id LIMIT 25
$$;

CREATE OR REPLACE FUNCTION public.read_member_education_desk()
RETURNS jsonb LANGUAGE sql STABLE SECURITY DEFINER SET search_path=public,pg_temp AS $$
  WITH actor AS (
    SELECT auth.uid() AS viewer,coalesce(has_role(auth.uid(),'admin') AND account_can_act(auth.uid()),false) AS editor
  ), eligible AS (
    SELECT DISTINCT q.review_scope FROM member_education_qualifications q,actor
    WHERE q.reviewer_id=actor.viewer AND q.revoked_at IS NULL AND q.verified_at<=now() AND q.expires_at>now()
      AND account_can_act(actor.viewer)
  ), author_scopes AS (
    SELECT DISTINCT q.scope FROM public.member_education_author_qualifications q,actor
    WHERE q.trainer_id=actor.viewer AND q.revoked_at IS NULL AND q.verified_at<=now() AND q.expires_at>now()
      AND EXISTS(SELECT 1 FROM public.profiles WHERE id=actor.viewer AND role='trainer')
      AND account_can_act(actor.viewer)
    UNION
    SELECT editor_scope.scope FROM actor, (VALUES ('fitness_education'),('clinical_education')) editor_scope(scope)
    WHERE actor.editor AND NOT EXISTS(SELECT 1 FROM public.profiles WHERE id=actor.viewer AND role='trainer')
  ), items AS (
    SELECT a.*,a.author_id=actor.viewer AND a.state NOT IN ('published','withdrawn')
        AND a.review_scope IN (SELECT scope FROM author_scopes) AS can_edit,
      a.author_id<>actor.viewer AND a.state='in_review'
        AND a.review_scope IN (SELECT review_scope FROM eligible) AS can_review,
      actor.editor AND a.state='approved' AND a.reviewer_id<>actor.viewer
        AND (a.author_qualification_id IS NULL OR a.author_id<>actor.viewer) AS can_publish,
      actor.editor AND a.state='published' AS can_withdraw
    FROM member_education_articles a,actor
    WHERE actor.editor OR (a.author_id=actor.viewer AND a.author_qualification_id IS NOT NULL) OR (a.state='in_review' AND a.author_id<>actor.viewer
      AND a.review_scope IN (SELECT review_scope FROM eligible))
    ORDER BY a.updated_at DESC,a.id LIMIT 50
  )
  SELECT jsonb_build_object(
    'editor',(SELECT editor FROM actor),'reviewer',EXISTS(SELECT 1 FROM eligible),
    'author_scopes',coalesce((SELECT jsonb_agg(scope ORDER BY scope) FROM author_scopes),'[]'::jsonb),
    'items',coalesce((SELECT jsonb_agg(jsonb_build_object(
      'id',id,'topic',topic,'review_scope',review_scope,'title',title,'body',body,'sources',sources,'state',state,
      'review_note',review_note,'revision',revision,'can_edit',can_edit,'can_review',can_review,
      'can_publish',can_publish,'can_withdraw',can_withdraw
    ) ORDER BY updated_at DESC,id) FROM items),'[]'::jsonb)
  )
$$;

COMMIT;
