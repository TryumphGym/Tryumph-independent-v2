BEGIN;

-- Creators and reviewers share the revision established by the existing trigger.
-- An older browser tab cannot replace a newer edit, review or cancellation.
DROP FUNCTION public.save_spotlight_draft_for_account(uuid,text,uuid,uuid,integer,text[],uuid,boolean);
CREATE FUNCTION public.save_spotlight_draft_for_account(
  p_owner uuid, p_type text, p_target uuid, p_package uuid, p_budget integer,
  p_tags text[], p_id uuid DEFAULT NULL, p_cancel boolean DEFAULT false,
  p_updated_at timestamptz DEFAULT NULL
)
RETURNS uuid LANGUAGE plpgsql SECURITY DEFINER SET search_path = ''
AS $$
BEGIN
  IF p_owner IS NULL OR p_owner IS DISTINCT FROM auth.uid()
    OR NOT public.account_can_act(p_owner, false)
  THEN
    RAISE EXCEPTION 'Expected trainer account required' USING ERRCODE = '42501';
  END IF;

  IF p_id IS NOT NULL THEN
    -- Acquire locks in the order used by the draft writer.
    PERFORM pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtext('spotlight:' || p_owner));
    PERFORM 1 FROM public.spotlight_campaigns
    WHERE id = p_id AND trainer_id = p_owner AND status = 'draft'
      AND updated_at = p_updated_at FOR UPDATE;
    IF NOT FOUND THEN
      RAISE EXCEPTION 'Draft changed or is unavailable. Reload campaigns before retrying.'
        USING ERRCODE = '40001';
    END IF;
  ELSIF p_cancel IS NOT FALSE OR p_updated_at IS NOT NULL THEN
    RAISE EXCEPTION 'Select an existing draft';
  END IF;

  RETURN public.save_spotlight_draft(p_type, p_target, p_package, p_budget, p_tags, p_id, p_cancel);
END;
$$;

REVOKE ALL ON FUNCTION public.save_spotlight_draft(text,uuid,uuid,integer,text[],uuid,boolean)
  FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.save_spotlight_draft_for_account(uuid,text,uuid,uuid,integer,text[],uuid,boolean,timestamptz)
  FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.save_spotlight_draft_for_account(uuid,text,uuid,uuid,integer,text[],uuid,boolean,timestamptz)
  TO authenticated;

COMMIT;
