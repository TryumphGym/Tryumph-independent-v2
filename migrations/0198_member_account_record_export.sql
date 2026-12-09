BEGIN;
CREATE INDEX account_export_posts ON public.posts(author_id,id) WHERE NOT is_hidden;
CREATE INDEX account_export_messages ON public.messages(sender_id,id);
CREATE INDEX account_export_admissions ON public.live_room_access(user_id,id);
CREATE INDEX account_export_program_orders ON public.program_orders(user_id,id) WHERE paid_at IS NOT NULL;
CREATE INDEX account_export_membership_receipts ON public.creator_receipts(user_id,id);

CREATE FUNCTION public.export_my_account_records(p_account uuid,p_section text,p_after uuid DEFAULT NULL)
RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path='' AS $export$
DECLARE viewer uuid := auth.uid(); result jsonb;
BEGIN
  IF viewer IS NULL OR p_account IS DISTINCT FROM viewer
     OR NOT EXISTS (SELECT 1 FROM public.profiles WHERE id=viewer)
  THEN RAISE EXCEPTION 'Account access required' USING ERRCODE='42501'; END IF;
  IF p_section = 'profile' AND p_after IS NULL THEN
    RETURN (SELECT jsonb_build_object('section',p_section,'next_cursor',NULL,'records',jsonb_build_array(
      jsonb_build_object('name',p.name,'role',p.role,'email',u.email,'created_at',p.created_at)))
      FROM public.profiles p JOIN auth.users u ON u.id=p.id WHERE p.id=viewer);
  END IF;
  IF p_section IS NULL OR p_section NOT IN ('posts','sent_messages','class_admissions','program_purchases','membership_payments')
  THEN RAISE EXCEPTION 'Unknown account export section' USING ERRCODE='22023'; END IF;

  WITH entries AS MATERIALIZED (
    SELECT id,record FROM (
      (SELECT p.id,jsonb_build_object('id',p.id,'text',p.text,'visibility',p.visibility,
        'audience',p.audience,'created_at',p.created_at) record
       FROM public.posts p WHERE p_section='posts' AND p.author_id=viewer AND NOT p.is_hidden
         AND (p_after IS NULL OR p.id>p_after) ORDER BY p.id LIMIT 101)
      UNION ALL
      (SELECT m.id,jsonb_build_object('id',m.id,'text',m.text,'created_at',m.created_at)
       FROM public.messages m WHERE p_section='sent_messages' AND m.sender_id=viewer
         AND (p_after IS NULL OR m.id>p_after) ORDER BY m.id LIMIT 101)
      UNION ALL
      (SELECT a.id,jsonb_build_object('id',a.id,'session_id',a.session_id,'status',a.status,
        'created_at',a.created_at,'first_joined_at',a.first_joined_at)
       FROM public.live_room_access a WHERE p_section='class_admissions' AND a.user_id=viewer
         AND (p_after IS NULL OR a.id>p_after) ORDER BY a.id LIMIT 101)
      UNION ALL
      (SELECT o.id,jsonb_build_object('id',o.id,'program_id',o.program_id,'price_cents',o.price_cents,
        'refunded_cents',o.refunded_cents,'status',o.status,'paid_at',o.paid_at)
       FROM public.program_orders o WHERE p_section='program_purchases' AND o.user_id=viewer
         AND o.paid_at IS NOT NULL AND (p_after IS NULL OR o.id>p_after) ORDER BY o.id LIMIT 101)
      UNION ALL
      (SELECT r.id,jsonb_build_object('id',r.id,'price_cents',r.price_cents,'refunded_cents',r.refunded_cents,
        'paid_at',r.paid_at,'period_start',r.period_start,'period_end',r.period_end)
       FROM public.creator_receipts r WHERE p_section='membership_payments' AND r.user_id=viewer
         AND (p_after IS NULL OR r.id>p_after) ORDER BY r.id LIMIT 101)
    ) selected
  ), page AS (SELECT id,record FROM entries ORDER BY id LIMIT 100)
  SELECT jsonb_build_object('section',p_section,
    'records',coalesce((SELECT jsonb_agg(record ORDER BY id) FROM page),'[]'::jsonb),
    'next_cursor',CASE WHEN (SELECT count(*) FROM entries)>100 THEN (SELECT id FROM page ORDER BY id DESC LIMIT 1) END)
    INTO result;
  RETURN result;
END;
$export$;
REVOKE ALL ON FUNCTION public.export_my_account_records(uuid,text,uuid) FROM PUBLIC,anon,authenticated,service_role;
GRANT EXECUTE ON FUNCTION public.export_my_account_records(uuid,text,uuid) TO authenticated;
COMMIT;
