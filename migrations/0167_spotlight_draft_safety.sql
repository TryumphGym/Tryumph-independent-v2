BEGIN;
ALTER TABLE public.spotlight_campaigns DROP CONSTRAINT spotlight_campaigns_target_type_check;
ALTER TABLE public.spotlight_campaigns ADD CONSTRAINT spotlight_campaigns_target_type_check CHECK(target_type IN ('profile','program','live','workout'));
-- Campaigns remain draft/cancelled only. Browser administrators may review,
-- but cannot reassign ownership, rewrite budgets or manufacture placements.
REVOKE UPDATE ON public.spotlight_campaigns FROM authenticated;
GRANT UPDATE (admin_eligible,admin_note,updated_at) ON public.spotlight_campaigns TO authenticated;
CREATE OR REPLACE FUNCTION public.save_spotlight_draft(p_type text,p_target uuid,p_package uuid,p_budget integer,p_tags text[],p_id uuid DEFAULT NULL,p_cancel boolean DEFAULT false)
RETURNS uuid LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
DECLARE result uuid; owner_id uuid:=auth.uid();
BEGIN
 IF owner_id IS NULL OR NOT EXISTS(SELECT 1 FROM public.profiles WHERE id=owner_id AND role='trainer')
 THEN RAISE EXCEPTION 'Verified trainer account required'; END IF;
 IF p_cancel IS TRUE THEN
   UPDATE public.spotlight_campaigns SET status='cancelled',admin_eligible=false,updated_at=now()
   WHERE id=p_id AND trainer_id=owner_id AND status='draft' RETURNING id INTO result;
   IF NOT FOUND THEN RAISE EXCEPTION 'Editable campaign not found'; END IF;
   RETURN result;
 END IF;
 IF p_cancel IS NULL OR p_type IS NULL OR p_target IS NULL OR p_package IS NULL OR p_budget IS NULL
 OR p_budget NOT BETWEEN 50 AND 1000000 OR p_tags IS NULL OR array_position(p_tags,NULL::text) IS NOT NULL
 OR NOT public.trainer_is_eligible(owner_id,false) OR NOT public.valid_discovery_tags(p_tags)
 OR cardinality(p_tags)>8 OR NOT p_tags <@ ARRAY['weight_loss','strength','core','flexibility','endurance','functional','running','wellness']
 OR NOT EXISTS(SELECT 1 FROM public.spotlight_packages WHERE id=p_package)
 OR NOT ((p_type='profile' AND p_target=owner_id)
 OR (p_type='program' AND EXISTS(SELECT 1 FROM public.discoverable_programs p WHERE p.id=p_target AND p.trainer_id=owner_id))
 OR (p_type='workout' AND EXISTS(SELECT 1 FROM public.public_workout_catalog v WHERE v.id=p_target AND v.user_id=owner_id))
 OR (p_type='live' AND EXISTS(SELECT 1 FROM public.live_sessions l WHERE l.id=p_target AND l.trainer_id=owner_id AND l.session_type='scheduled' AND l.status='scheduled' AND l.starts_at>now() AND public.trainer_is_eligible(owner_id,true))))
 THEN RAISE EXCEPTION 'Verified owner and an eligible profile, approved workout, approved program or scheduled live required'; END IF;
 PERFORM pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtext('spotlight:'||owner_id));
 IF p_id IS NULL THEN
  IF (SELECT count(*) FROM public.spotlight_campaigns WHERE trainer_id=owner_id AND status='draft')>=20 THEN RAISE EXCEPTION 'Manage your existing drafts first'; END IF;
  INSERT INTO public.spotlight_campaigns(trainer_id,target_type,target_id,package_id,budget_cents,tags) VALUES(owner_id,p_type,p_target,p_package,p_budget,p_tags) RETURNING id INTO result;
 ELSE
  UPDATE public.spotlight_campaigns SET target_type=p_type,target_id=p_target,package_id=p_package,budget_cents=p_budget,tags=p_tags,admin_eligible=false,admin_note='',updated_at=now()
  WHERE id=p_id AND trainer_id=owner_id AND status='draft' RETURNING id INTO result;
  IF NOT FOUND THEN RAISE EXCEPTION 'Editable campaign not found'; END IF;
 END IF;
 RETURN result;
END;
$$;
CREATE FUNCTION public.save_spotlight_draft_for_account(p_owner uuid,p_type text,p_target uuid,p_package uuid,p_budget integer,p_tags text[],p_id uuid DEFAULT NULL,p_cancel boolean DEFAULT false)
RETURNS uuid LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
BEGIN
 IF p_owner IS NULL OR p_owner IS DISTINCT FROM auth.uid() THEN RAISE EXCEPTION 'Expected trainer account required' USING ERRCODE='42501'; END IF;
 RETURN public.save_spotlight_draft(p_type,p_target,p_package,p_budget,p_tags,p_id,p_cancel);
END;
$$;
REVOKE ALL ON FUNCTION public.save_spotlight_draft_for_account(uuid,text,uuid,uuid,integer,text[],uuid,boolean) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.save_spotlight_draft_for_account(uuid,text,uuid,uuid,integer,text[],uuid,boolean) TO authenticated;
COMMIT;
