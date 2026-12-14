BEGIN;

-- Remove previously collected weight-goal topics from the derived analytics
-- table. No account, private goal, payment or provider record is touched.
DELETE FROM public.discovery_demand
  WHERE topic->>'term'='weight loss' OR topic->'tags' ? 'weight_loss';
ALTER TABLE public.discovery_demand ADD CONSTRAINT discovery_demand_excludes_weight_goals
  CHECK (topic->>'term' IS DISTINCT FROM 'weight loss'
    AND NOT coalesce(topic->'tags' ? 'weight_loss',false));

ALTER FUNCTION public.record_discovery_demand(text,text,text[],text,text[],integer,text,integer,boolean,text[])
  RENAME TO record_discovery_demand_v68;
REVOKE ALL ON FUNCTION public.record_discovery_demand_v68(text,text,text[],text,text[],integer,text,integer,boolean,text[])
  FROM PUBLIC,anon,authenticated,service_role;

CREATE FUNCTION public.record_discovery_demand(p_source text,p_query text DEFAULT '',p_tags text[] DEFAULT '{}',
  p_category text DEFAULT '',p_equipment text[] DEFAULT '{}',p_length integer DEFAULT 0,
  p_difficulty text DEFAULT '',p_min_length integer DEFAULT 0,p_exact boolean DEFAULT false,p_categories text[] DEFAULT '{}')
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
BEGIN
  IF lower(trim(regexp_replace(coalesce(p_query,''),'[[:space:]]+',' ','g')))='weight loss'
    OR 'weight_loss'=ANY(p_tags) THEN RETURN; END IF;
  PERFORM public.record_discovery_demand_v68(p_source,p_query,p_tags,p_category,p_equipment,
    p_length,p_difficulty,p_min_length,p_exact,p_categories);
END $$;
REVOKE ALL ON FUNCTION public.record_discovery_demand(text,text,text[],text,text[],integer,text,integer,boolean,text[])
  FROM PUBLIC,anon,authenticated,service_role;
GRANT EXECUTE ON FUNCTION public.record_discovery_demand(text,text,text[],text,text[],integer,text,integer,boolean,text[])
  TO authenticated;
COMMIT;
