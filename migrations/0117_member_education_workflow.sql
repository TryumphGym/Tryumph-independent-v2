BEGIN;

CREATE TABLE public.member_education_qualifications (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  reviewer_id uuid NOT NULL REFERENCES auth.users(id),
  review_scope text NOT NULL CHECK (review_scope IN ('fitness_education','clinical_education')),
  evidence_reference text NOT NULL CHECK (length(trim(evidence_reference)) BETWEEN 1 AND 500),
  verified_at timestamptz NOT NULL DEFAULT now(),
  expires_at timestamptz NOT NULL CHECK (isfinite(expires_at) AND expires_at>verified_at),
  revoked_at timestamptz
);
CREATE INDEX member_education_qualifications_by_reviewer
  ON public.member_education_qualifications(reviewer_id,review_scope,expires_at DESC)
  WHERE revoked_at IS NULL;

CREATE TABLE public.member_education_articles (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  author_id uuid NOT NULL REFERENCES auth.users(id),
  topic text NOT NULL CHECK (topic IN ('weight_patterns','strength','recovery','consistency','non_scale_progress','core_observations')),
  review_scope text NOT NULL CHECK (review_scope IN ('fitness_education','clinical_education')),
  title text NOT NULL CHECK (length(trim(title)) BETWEEN 1 AND 120),
  body text NOT NULL CHECK (length(trim(body)) BETWEEN 1 AND 6000),
  sources text[] NOT NULL CHECK (cardinality(sources) BETWEEN 1 AND 6),
  state text NOT NULL DEFAULT 'draft' CHECK (state IN ('draft','in_review','approved','changes_requested','published','withdrawn')),
  review_note text NOT NULL DEFAULT '' CHECK (length(review_note)<=1000),
  reviewer_id uuid REFERENCES auth.users(id),
  qualification_id uuid REFERENCES public.member_education_qualifications(id),
  reviewed_at timestamptz,
  published_at timestamptz,
  published_by uuid REFERENCES auth.users(id),
  updated_at timestamptz NOT NULL DEFAULT now(),
  revision uuid NOT NULL DEFAULT gen_random_uuid(),
  CONSTRAINT core_education_requires_clinical_review CHECK(topic<>'core_observations' OR review_scope='clinical_education'),
  CONSTRAINT reviewed_member_education_provenance CHECK (
    (state IN ('draft','in_review') AND reviewer_id IS NULL AND qualification_id IS NULL AND reviewed_at IS NULL)
    OR (state IN ('approved','changes_requested','published','withdrawn')
     AND reviewer_id IS NOT NULL AND qualification_id IS NOT NULL AND reviewed_at IS NOT NULL
     AND reviewer_id<>author_id)),
  CONSTRAINT published_member_education_provenance CHECK (
    (state IN ('published','withdrawn') AND published_at IS NOT NULL
      AND published_by IS NOT NULL AND published_by<>reviewer_id)
    OR (state NOT IN ('published','withdrawn') AND published_at IS NULL AND published_by IS NULL))
);
CREATE INDEX member_education_catalog_by_topic
  ON public.member_education_articles(topic,published_at DESC,id) WHERE state='published';
CREATE TABLE public.member_education_audit (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  article_id uuid NOT NULL REFERENCES public.member_education_articles(id),
  revision uuid NOT NULL,
  actor_id uuid NOT NULL REFERENCES auth.users(id),
  decision text NOT NULL CHECK (decision IN ('approved','changes_requested','published','withdrawn')),
  qualification_id uuid REFERENCES public.member_education_qualifications(id),
  note text CHECK (length(note)<=1000),
  created_at timestamptz NOT NULL DEFAULT now()
);
ALTER TABLE public.member_education_audit ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.member_education_articles ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.member_education_qualifications ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.member_education_articles,public.member_education_qualifications,public.member_education_audit FROM PUBLIC,anon,authenticated,service_role;
GRANT SELECT ON public.member_education_articles,public.member_education_qualifications,public.member_education_audit TO service_role;

-- A verified external qualification reference is recorded only through trusted operations.
CREATE FUNCTION public.attest_member_education_reviewer(
  p_reviewer uuid,p_scope text,p_reference text,p_expires timestamptz
) RETURNS uuid LANGUAGE plpgsql SECURITY DEFINER SET search_path=public,pg_temp AS $$
DECLARE qualification uuid;
BEGIN
  IF NOT EXISTS(SELECT 1 FROM profiles WHERE id=p_reviewer) THEN
    RAISE EXCEPTION 'A reviewer account is required';
  END IF;
  INSERT INTO member_education_qualifications(reviewer_id,review_scope,evidence_reference,expires_at)
    VALUES(p_reviewer,p_scope,trim(p_reference),p_expires) RETURNING id INTO qualification;
  RETURN qualification;
END
$$;

CREATE FUNCTION public.revoke_member_education_reviewer(p_qualification uuid)
RETURNS void LANGUAGE sql SECURITY DEFINER SET search_path=public,pg_temp AS $$
  UPDATE member_education_qualifications SET revoked_at=coalesce(revoked_at,now())
    WHERE id=p_qualification
$$;

CREATE FUNCTION public.save_member_education_draft(p_id uuid,p_topic text,p_scope text,p_title text,p_body text,p_sources text[],p_submit boolean)
RETURNS uuid LANGUAGE plpgsql SECURITY DEFINER SET search_path=public,pg_temp AS $$
DECLARE author uuid := auth.uid();
DECLARE next_state text := CASE WHEN p_submit THEN 'in_review' ELSE 'draft' END;
DECLARE item uuid;
BEGIN
  IF NOT has_role(author,'admin') OR NOT account_can_act(author) OR p_submit IS NULL
    OR EXISTS(SELECT 1 FROM unnest(p_sources) url
      WHERE url IS NULL OR length(url)>500 OR strpos(url,chr(92))>0
        OR url !~ '^https://[A-Za-z0-9.-]+(:[0-9]+)?([/?#][^[:space:]]*)?$')
  THEN RAISE EXCEPTION 'An editor and valid HTTPS evidence links are required'; END IF;
  IF p_id IS NULL THEN
    INSERT INTO member_education_articles(author_id,topic,review_scope,title,body,sources,state)
      VALUES(author,p_topic,p_scope,trim(p_title),trim(p_body),p_sources,next_state) RETURNING id INTO item;
  ELSE
    UPDATE member_education_articles SET
      topic=p_topic,review_scope=p_scope,title=trim(p_title),body=trim(p_body),sources=p_sources,state=next_state,
      reviewer_id=NULL,qualification_id=NULL,reviewed_at=NULL,review_note='',updated_at=now(),revision=gen_random_uuid()
      WHERE id=p_id AND author_id=author AND state NOT IN ('published','withdrawn') RETURNING id INTO item;
  END IF;
  IF item IS NULL THEN RAISE EXCEPTION 'Only the author may revise an unpublished item'; END IF;
  RETURN item;
END
$$;

CREATE FUNCTION public.review_member_education(p_id uuid,p_revision uuid,p_approve boolean,p_note text)
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path=public,pg_temp AS $$
DECLARE reviewer uuid := auth.uid();
DECLARE article member_education_articles%ROWTYPE;
DECLARE qualified uuid;
BEGIN
  SELECT * INTO article FROM member_education_articles WHERE id=p_id FOR UPDATE;
  IF NOT FOUND OR reviewer IS NULL OR reviewer=article.author_id OR NOT account_can_act(reviewer)
    OR article.state<>'in_review' OR article.revision IS DISTINCT FROM p_revision
    OR p_approve IS NULL OR p_note IS NULL OR length(trim(p_note)) NOT BETWEEN 1 AND 1000
  THEN RAISE EXCEPTION 'Independent review of the current submitted text and a review note are required'; END IF;
  SELECT id INTO qualified FROM member_education_qualifications WHERE reviewer_id=reviewer
    AND review_scope=article.review_scope AND revoked_at IS NULL AND verified_at<=now() AND expires_at>now()
    ORDER BY expires_at DESC,id LIMIT 1 FOR SHARE;
  IF qualified IS NULL THEN RAISE EXCEPTION 'Current subject-matched verified qualifications required'; END IF;
  UPDATE member_education_articles SET state=CASE WHEN p_approve THEN 'approved' ELSE 'changes_requested' END,
    reviewer_id=reviewer,qualification_id=qualified,reviewed_at=now(),review_note=trim(p_note),updated_at=now()
  WHERE id=p_id;
  INSERT INTO member_education_audit(article_id,revision,actor_id,decision,qualification_id,note)
  VALUES(p_id,article.revision,reviewer,CASE WHEN p_approve THEN 'approved' ELSE 'changes_requested' END,qualified,trim(p_note));
END
$$;

CREATE FUNCTION public.set_member_education_publication(p_id uuid,p_revision uuid,p_publish boolean)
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

CREATE FUNCTION public.read_member_education(p_topic text)
RETURNS TABLE(id uuid,title text,body text,sources text[],published_at timestamptz)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path=public,pg_temp AS $$
  SELECT a.id,a.title,a.body,a.sources,a.published_at
  FROM member_education_articles a JOIN member_education_qualifications q ON q.id=a.qualification_id
  WHERE auth.uid() IS NOT NULL AND account_can_act(auth.uid(),false)
    AND EXISTS(SELECT 1 FROM profiles WHERE profiles.id=auth.uid() AND role='member')
    AND a.topic=p_topic AND a.state='published' AND q.revoked_at IS NULL
    AND q.reviewer_id=a.reviewer_id AND q.review_scope=a.review_scope
    AND a.reviewed_at>=q.verified_at AND a.reviewed_at<q.expires_at
  ORDER BY a.published_at DESC,a.id LIMIT 25
$$;

CREATE FUNCTION public.read_member_education_desk()
RETURNS jsonb LANGUAGE sql STABLE SECURITY DEFINER SET search_path=public,pg_temp AS $$
  WITH actor AS (
    SELECT auth.uid() AS viewer,coalesce(has_role(auth.uid(),'admin') AND account_can_act(auth.uid()),false) AS editor
  ), eligible AS (
    SELECT DISTINCT q.review_scope FROM member_education_qualifications q,actor
    WHERE q.reviewer_id=actor.viewer AND q.revoked_at IS NULL AND q.verified_at<=now() AND q.expires_at>now()
      AND account_can_act(actor.viewer)
  ), items AS (
    SELECT a.*,a.author_id=actor.viewer AND a.state NOT IN ('published','withdrawn') AS can_edit,
      a.author_id<>actor.viewer AND a.state='in_review'
        AND a.review_scope IN (SELECT review_scope FROM eligible) AS can_review,
      actor.editor AND a.state='approved' AND a.reviewer_id<>actor.viewer AS can_publish,
      actor.editor AND a.state='published' AS can_withdraw
    FROM member_education_articles a,actor
    WHERE actor.editor OR (a.state='in_review' AND a.author_id<>actor.viewer
      AND a.review_scope IN (SELECT review_scope FROM eligible))
    ORDER BY a.updated_at DESC,a.id LIMIT 50
  )
  SELECT jsonb_build_object(
    'editor',(SELECT editor FROM actor),'reviewer',EXISTS(SELECT 1 FROM eligible),
    'items',coalesce((SELECT jsonb_agg(jsonb_build_object(
      'id',id,'topic',topic,'review_scope',review_scope,'title',title,'body',body,'sources',sources,'state',state,
      'review_note',review_note,'revision',revision,'can_edit',can_edit,'can_review',can_review,
      'can_publish',can_publish,'can_withdraw',can_withdraw
    ) ORDER BY updated_at DESC,id) FROM items),'[]'::jsonb)
  )
$$;

REVOKE ALL ON FUNCTION public.attest_member_education_reviewer(uuid,text,text,timestamptz),
  public.revoke_member_education_reviewer(uuid),public.save_member_education_draft(uuid,text,text,text,text,text[],boolean),
  public.review_member_education(uuid,uuid,boolean,text),public.set_member_education_publication(uuid,uuid,boolean),
  public.read_member_education(text),public.read_member_education_desk() FROM PUBLIC,anon,authenticated,service_role;
GRANT EXECUTE ON FUNCTION public.attest_member_education_reviewer(uuid,text,text,timestamptz),
  public.revoke_member_education_reviewer(uuid) TO service_role;
GRANT EXECUTE ON FUNCTION public.save_member_education_draft(uuid,text,text,text,text,text[],boolean),
  public.review_member_education(uuid,uuid,boolean,text),public.set_member_education_publication(uuid,uuid,boolean),
  public.read_member_education(text),public.read_member_education_desk() TO authenticated;

COMMIT;
