BEGIN;
-- Manual founder records are planning/accounting observations only. They are
-- not payments, bank transactions, provider calls or automatic bookkeeping.
CREATE TABLE public.founder_operating_costs (
 id uuid PRIMARY KEY, owner_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
 month date NOT NULL CHECK(isfinite(month) AND extract(day FROM month)=1),
 category text NOT NULL CHECK(category IN ('hosting','operating')),
 label text NOT NULL CHECK(char_length(btrim(label)) BETWEEN 1 AND 100),
 basis text NOT NULL CHECK(basis IN ('reported','estimate')),
 cents integer NOT NULL CHECK(cents BETWEEN 0 AND 100000000),
 updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX founder_operating_costs_month ON public.founder_operating_costs(owner_id,month,id);
CREATE TABLE public.founder_provider_observations (
 owner_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
 provider text NOT NULL CHECK(provider IN ('Supabase','Cloudflare','Bunny.net','LiveKit','Stripe','Resend','AdSense','Other')),
 observed_on date NOT NULL CHECK(isfinite(observed_on)),
 usage_amount numeric CHECK(usage_amount BETWEEN 0 AND 1000000000000),
 usage_limit numeric CHECK(usage_limit BETWEEN 0.000001 AND 1000000000000),
 usage_unit text NOT NULL CHECK(usage_unit IN ('','minutes','GB','requests','emails','USD','other')),
 credit_cents integer CHECK(credit_cents BETWEEN 0 AND 100000000),
 credit_expires date CHECK(credit_expires IS NULL OR isfinite(credit_expires)),
 updated_at timestamptz NOT NULL DEFAULT now(),
 PRIMARY KEY(owner_id,provider),
 CHECK((usage_amount IS NULL AND usage_limit IS NULL AND usage_unit='') OR (usage_amount IS NOT NULL AND usage_unit<>'')),
 CHECK(credit_expires IS NULL OR credit_cents IS NOT NULL),
 CHECK(usage_amount IS NOT NULL OR credit_cents IS NOT NULL)
);
ALTER TABLE public.founder_operating_costs ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.founder_provider_observations ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.founder_operating_costs,public.founder_provider_observations FROM PUBLIC,anon,authenticated;
-- The server additionally checks the configured founder identity before any call.
CREATE FUNCTION public.founder_operating_snapshot(p_owner uuid,p_month date)
RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path='' AS $$
BEGIN
 IF p_owner IS NULL OR NOT public.has_role(p_owner,'admin') OR p_month IS NULL OR NOT isfinite(p_month)
 OR extract(day FROM p_month)<>1 THEN RAISE EXCEPTION 'Founder and valid month required' USING ERRCODE='42501'; END IF;
 RETURN jsonb_build_object(
 'costs',coalesce((SELECT jsonb_agg(to_jsonb(x) ORDER BY x.updated_at DESC,x.id) FROM (
   SELECT id,category,label,basis,cents,updated_at FROM public.founder_operating_costs
   WHERE owner_id=p_owner AND month=p_month ORDER BY updated_at DESC,id LIMIT 100) x),'[]'::jsonb),
 'costCount',(SELECT count(*) FROM public.founder_operating_costs WHERE owner_id=p_owner AND month=p_month),
 'totals',(SELECT jsonb_build_object(
   'reportedHosting',coalesce(sum(cents) FILTER(WHERE basis='reported' AND category='hosting'),0),
   'estimatedHosting',coalesce(sum(cents) FILTER(WHERE basis='estimate' AND category='hosting'),0),
   'reportedOperating',coalesce(sum(cents) FILTER(WHERE basis='reported' AND category='operating'),0),
   'estimatedOperating',coalesce(sum(cents) FILTER(WHERE basis='estimate' AND category='operating'),0),
   'reportedCount',count(*) FILTER(WHERE basis='reported'),'estimateCount',count(*) FILTER(WHERE basis='estimate')
 ) FROM public.founder_operating_costs WHERE owner_id=p_owner AND month=p_month),
 'providers',coalesce((SELECT jsonb_agg(to_jsonb(x) ORDER BY x.provider) FROM (
   SELECT provider,observed_on,usage_amount,usage_limit,usage_unit,credit_cents,credit_expires
   FROM public.founder_provider_observations WHERE owner_id=p_owner) x),'[]'::jsonb)
 );
END;
$$;
CREATE FUNCTION public.save_founder_operating_cost(p_owner uuid,p_id uuid,p_month date,p_category text,p_label text,p_basis text,p_cents integer)
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
BEGIN
 IF p_owner IS NULL OR NOT public.has_role(p_owner,'admin') THEN RAISE EXCEPTION 'Founder required' USING ERRCODE='42501'; END IF;
 IF p_id IS NULL OR p_month IS NULL OR NOT isfinite(p_month) OR extract(day FROM p_month)<>1
 OR p_label IS NULL OR char_length(btrim(p_label)) NOT BETWEEN 1 AND 100
 OR p_basis IS NULL OR p_category IS NULL OR p_cents IS NULL
 OR (p_basis='reported' AND p_month>date_trunc('month',now() AT TIME ZONE 'UTC')::date)
 THEN RAISE EXCEPTION 'Invalid cost record' USING ERRCODE='22023'; END IF;
 INSERT INTO public.founder_operating_costs(id,owner_id,month,category,label,basis,cents)
 VALUES(p_id,p_owner,p_month,p_category,btrim(p_label),p_basis,p_cents)
 ON CONFLICT(id) DO UPDATE SET month=excluded.month,category=excluded.category,label=excluded.label,basis=excluded.basis,cents=excluded.cents,updated_at=now()
 WHERE founder_operating_costs.owner_id=p_owner;
 IF NOT FOUND THEN RAISE EXCEPTION 'Cost record unavailable' USING ERRCODE='42501'; END IF;
END;
$$;
CREATE FUNCTION public.remove_founder_operating_cost(p_owner uuid,p_id uuid)
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
BEGIN
 IF p_owner IS NULL OR NOT public.has_role(p_owner,'admin') THEN RAISE EXCEPTION 'Founder required' USING ERRCODE='42501'; END IF;
 DELETE FROM public.founder_operating_costs WHERE id=p_id AND owner_id=p_owner;
END;
$$;
CREATE FUNCTION public.save_founder_provider_observation(p_owner uuid,p_provider text,p_observed date,p_amount numeric,p_limit numeric,p_unit text,p_credit integer,p_expiry date)
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
BEGIN
 IF p_owner IS NULL OR NOT public.has_role(p_owner,'admin') THEN RAISE EXCEPTION 'Founder required' USING ERRCODE='42501'; END IF;
 IF p_observed IS NULL OR NOT isfinite(p_observed) OR p_observed>(now() AT TIME ZONE 'UTC')::date
 THEN RAISE EXCEPTION 'Valid observed date required' USING ERRCODE='22023'; END IF;
 INSERT INTO public.founder_provider_observations(owner_id,provider,observed_on,usage_amount,usage_limit,usage_unit,credit_cents,credit_expires)
 VALUES(p_owner,p_provider,p_observed,p_amount,p_limit,p_unit,p_credit,p_expiry)
 ON CONFLICT(owner_id,provider) DO UPDATE SET observed_on=excluded.observed_on,usage_amount=excluded.usage_amount,usage_limit=excluded.usage_limit,usage_unit=excluded.usage_unit,credit_cents=excluded.credit_cents,credit_expires=excluded.credit_expires,updated_at=now()
 WHERE founder_provider_observations.observed_on<=excluded.observed_on;
 IF NOT FOUND THEN RAISE EXCEPTION 'Observation is older than the current entry' USING ERRCODE='22023'; END IF;
END;
$$;
REVOKE ALL ON FUNCTION public.founder_operating_snapshot(uuid,date),public.save_founder_operating_cost(uuid,uuid,date,text,text,text,integer),public.remove_founder_operating_cost(uuid,uuid),public.save_founder_provider_observation(uuid,text,date,numeric,numeric,text,integer,date) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.founder_operating_snapshot(uuid,date),public.save_founder_operating_cost(uuid,uuid,date,text,text,text,integer),public.remove_founder_operating_cost(uuid,uuid),public.save_founder_provider_observation(uuid,text,date,numeric,numeric,text,integer,date) TO service_role;
COMMIT;
