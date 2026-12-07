BEGIN;
ALTER TABLE public.program_drafts ADD CONSTRAINT program_draft_pdf_daily_minutes_check CHECK (NOT (document ? 'pdf_daily_minutes') OR CASE WHEN jsonb_typeof(document->'pdf_daily_minutes')='number' THEN (document->>'pdf_daily_minutes')::numeric BETWEEN 1 AND 300 AND trunc((document->>'pdf_daily_minutes')::numeric)=(document->>'pdf_daily_minutes')::numeric ELSE false END);
ALTER TABLE public.program_editions ADD CONSTRAINT program_edition_pdf_daily_minutes_check CHECK (NOT (document ? 'pdf_daily_minutes') OR CASE WHEN jsonb_typeof(document->'pdf_daily_minutes')='number' THEN (document->>'pdf_daily_minutes')::numeric BETWEEN 1 AND 300 AND trunc((document->>'pdf_daily_minutes')::numeric)=(document->>'pdf_daily_minutes')::numeric ELSE false END);
-- Apply the same eligibility boundary to the older public catalog consumers,
-- including dashboard suggestions. Private library and entitlement functions
-- do not use this public projection to authorize existing purchases.
CREATE OR REPLACE FUNCTION tryumph_internal.public_program_edition_approved(p_program_id uuid,p_edition_id uuid)
RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path='' AS $
 SELECT EXISTS(
  SELECT 1 FROM public.program_editions e JOIN public.trainer_programs p ON p.id=e.program_id
  WHERE e.id=p_edition_id AND p.id=p_program_id AND p.current_edition=e.id
    AND e.review_status='approved' AND p.builder_version=2 AND p.published AND NOT p.blocked
    AND public.trainer_is_eligible(p.trainer_id,false)
    AND public.program_edition_pdfs_ready(e.id)
    AND NOT EXISTS(SELECT 1 FROM public.program_edition_videos x JOIN public.trainer_videos v ON v.id=x.video_id WHERE x.edition_id=e.id AND v.review_status<>'approved')
    AND NOT EXISTS(SELECT 1 FROM public.program_edition_images x JOIN public.program_images i ON i.id=x.image_id WHERE x.edition_id=e.id AND i.review_status<>'approved')
 );
$;
REVOKE ALL ON FUNCTION tryumph_internal.public_program_edition_approved(uuid,uuid) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION tryumph_internal.public_program_edition_approved(uuid,uuid) TO anon,authenticated,service_role;
-- Public discovery returns only curated card metadata, never edition documents,
-- protected media paths, asset IDs, enrollment identities or member preferences.
CREATE FUNCTION public.search_program_directory(
 p_query text DEFAULT '', p_format text DEFAULT 'all', p_access text DEFAULT 'all',
 p_min_price integer DEFAULT 0,p_max_price integer DEFAULT 1000000,
 p_difficulty text DEFAULT 'all',p_goals text[] DEFAULT '{}',p_equipment text DEFAULT '',
 p_max_weeks integer DEFAULT 52,p_max_daily_minutes integer DEFAULT 0,
 p_category text DEFAULT 'all',p_trainer uuid DEFAULT NULL,p_sort text DEFAULT 'relevance',
 p_preferred_goal text DEFAULT '',p_preferred_difficulty text DEFAULT 'all',p_page integer DEFAULT 0
) RETURNS TABLE(id uuid,trainer_id uuid,trainer_name text,title text,description text,
 cover_url text,media_format text,duration_weeks integer,difficulty text,access_mode text,
 price_cents integer,access_period text,daily_minutes integer,popularity_floor bigint)
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path='' AS $$
BEGIN
 IF p_query IS NULL OR char_length(p_query)>120 OR p_format NOT IN ('all','pdf','video','mixed')
 OR p_access NOT IN ('all','free','paid','members','native','external')
 OR p_min_price NOT BETWEEN 0 AND 1000000 OR p_max_price NOT BETWEEN p_min_price AND 1000000
 OR p_difficulty NOT IN ('all','Beginner','Intermediate','Advanced','All levels')
 OR p_preferred_difficulty NOT IN ('all','Beginner','Intermediate','Advanced','All levels')
 OR p_preferred_goal NOT IN ('','strength','core','flexibility','endurance','functional','running','wellness')
 OR NOT coalesce(p_goals,'{}') <@ ARRAY['weight_loss','strength','core','flexibility','endurance','functional','running','wellness','prenatal','postpartum','pelvic_floor','menopause','senior','returning','body_full','body_upper','body_lower','body_core','low_impact','no_jumping','joint_friendly','arthritis_friendly','limited_mobility','seated','balance','back_friendly','rehabilitation','beginner','adaptive']
 OR cardinality(p_goals)>30 OR char_length(p_equipment)>100 OR char_length(p_category)>80
 OR p_max_weeks NOT BETWEEN 1 AND 52 OR p_max_daily_minutes NOT BETWEEN 0 AND 6000
 OR p_sort NOT IN ('relevance','newest','price_low','price_high','popularity') OR p_page NOT BETWEEN 0 AND 10000
 THEN RAISE EXCEPTION 'Invalid discovery filters' USING ERRCODE='22023'; END IF;
 RETURN QUERY
 WITH eligible AS (
   SELECT p.id AS pid,p.trainer_id AS tid,t.name AS trainer,p.title AS name,p.description AS descr,p.created_at,
     p.summary AS s,p.discovery_focus_tags AS tags,p.current_edition,(edition.document->>'pdf_daily_minutes')::numeric::integer AS pdf_estimate,
     EXISTS(SELECT 1 FROM public.program_edition_assets a WHERE a.edition_id=p.current_edition) AS has_pdf,
     EXISTS(SELECT 1 FROM public.program_edition_videos v WHERE v.edition_id=p.current_edition) AS has_video
   FROM public.discoverable_programs p JOIN public.profiles t ON t.id=p.trainer_id JOIN public.program_editions edition ON edition.id=p.current_edition
   WHERE public.trainer_is_eligible(p.trainer_id,false)
     AND tryumph_internal.public_program_edition_approved(p.id,p.current_edition)
     AND public.program_edition_pdfs_ready(p.current_edition)
     AND NOT EXISTS(SELECT 1 FROM public.program_edition_videos x JOIN public.trainer_videos v ON v.id=x.video_id WHERE x.edition_id=p.current_edition AND v.review_status<>'approved')
     AND NOT EXISTS(SELECT 1 FROM public.program_edition_images x JOIN public.program_images i ON i.id=x.image_id WHERE x.edition_id=p.current_edition AND i.review_status<>'approved')
     AND (p_trainer IS NULL OR p.trainer_id=p_trainer)
 ), metadata AS (
   SELECT e.*,CASE WHEN has_pdf AND has_video THEN 'mixed' WHEN has_pdf THEN 'pdf' WHEN has_video THEN 'video' ELSE 'other' END AS fmt,
     (s->>'duration_weeks')::integer AS weeks,(s->>'price_cents')::integer AS cents,
     CASE WHEN has_pdf AND NOT has_video THEN pdf_estimate ELSE (SELECT CASE WHEN count(*)>0 AND bool_and(d.known) THEN ceil(max(d.seconds)/60.0)::integer END FROM (
       SELECT sum((w.value->>'duration_seconds')::integer) AS seconds,
         bool_and(coalesce((w.value->>'duration_seconds')::integer,0)>0) AS known
       FROM jsonb_array_elements(coalesce(e.s->'included_schedule','[]'::jsonb)) WITH ORDINALITY wk(value,week_no)
       CROSS JOIN LATERAL jsonb_array_elements(coalesce(wk.value->'days','[]'::jsonb)) WITH ORDINALITY day(value,day_no)
       CROSS JOIN LATERAL jsonb_array_elements(coalesce(day.value->'workouts','[]'::jsonb)) w(value)
       GROUP BY wk.week_no,day.day_no
     ) d) END AS daily
   FROM eligible e
 ), filtered AS (
   SELECT m.*,
     CASE WHEN p_sort='popularity' THEN (SELECT CASE WHEN count(*)>=10 THEN count(*)/10*10 END FROM (
       SELECT n.user_id FROM public.program_enrollments n WHERE n.program_id=m.pid AND n.state='active' AND n.user_id<>m.tid
       UNION SELECT n.user_id FROM public.program_subscription_enrollments n WHERE n.program_id=m.pid AND n.user_id<>m.tid
     ) people) END AS popular,
     (CASE WHEN p_query<>'' AND lower(m.name)=lower(p_query) THEN 4 WHEN p_query<>'' AND strpos(lower(m.name),lower(p_query))>0 THEN 2 ELSE 0 END
      + CASE WHEN p_preferred_goal<>'' AND p_preferred_goal=ANY(m.tags) THEN 2 ELSE 0 END
      + CASE WHEN p_preferred_difficulty<>'all' AND m.s->>'difficulty'=p_preferred_difficulty THEN 1 ELSE 0 END) AS relevance
   FROM metadata m
   WHERE (p_query='' OR strpos(lower(m.name||' '||m.descr||' '||m.trainer),lower(p_query))>0)
     AND (p_format='all' OR m.fmt=p_format)
     AND (p_access='all' OR (p_access='paid' AND m.s->>'mode' IN ('native','external')) OR m.s->>'mode'=p_access)
     AND ((p_min_price=0 AND p_max_price=1000000) OR (m.s->>'mode' IN ('free','native') AND m.cents BETWEEN p_min_price AND p_max_price))
     AND (p_difficulty='all' OR m.s->>'difficulty'=p_difficulty)
     AND m.tags @> coalesce(p_goals,'{}')
     AND (p_equipment='' OR (p_equipment='No equipment' AND (coalesce(m.s->'equipment','[]'::jsonb)='[]'::jsonb OR m.s->'equipment' <@ '["No equipment"]'::jsonb)) OR (p_equipment<>'No equipment' AND EXISTS(SELECT 1 FROM jsonb_array_elements_text(coalesce(m.s->'equipment','[]'::jsonb)) g WHERE lower(g)=lower(p_equipment))))
     AND m.weeks<=p_max_weeks AND (p_max_daily_minutes=0 OR m.daily<=p_max_daily_minutes)
     AND (p_category='all' OR m.s->>'category'=p_category)
 )
 SELECT f.pid,f.tid,f.trainer,f.name,f.descr,coalesce(f.s->>'cover_url',''),f.fmt,f.weeks,
   f.s->>'difficulty',f.s->>'mode',f.cents,f.s->>'access_period',f.daily,f.popular
 FROM filtered f
 ORDER BY CASE WHEN p_sort='relevance' THEN f.relevance END DESC NULLS LAST,
   CASE WHEN p_sort='popularity' THEN f.popular END DESC NULLS LAST,
   CASE WHEN p_sort='price_low' AND f.s->>'mode' IN ('free','native') THEN f.cents END ASC NULLS LAST,
   CASE WHEN p_sort='price_high' AND f.s->>'mode' IN ('free','native') THEN f.cents END DESC NULLS LAST,
   f.created_at DESC,f.pid DESC
 LIMIT 13 OFFSET p_page*12;
END;
$$;
REVOKE ALL ON FUNCTION public.search_program_directory(text,text,text,integer,integer,text,text[],text,integer,integer,text,uuid,text,text,text,integer) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.search_program_directory(text,text,text,integer,integer,text,text[],text,integer,integer,text,uuid,text,text,text,integer) TO anon,authenticated;
COMMIT;
