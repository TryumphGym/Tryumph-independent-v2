BEGIN;
-- Opt-in profile visibility is separate from private matching preferences.
-- Only a deliberately shared general interest and existing display name are
-- returned. No health, demographic, location or private fitness fields.
CREATE TABLE public.member_partner_discovery (
  user_id uuid PRIMARY KEY REFERENCES auth.users(id) ON DELETE CASCADE,
  interest text NOT NULL DEFAULT '' CHECK(interest IN ('','strength','core','flexibility','endurance','functional','running','wellness')),
  updated_at timestamptz NOT NULL DEFAULT now()
);
ALTER TABLE public.member_partner_discovery ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.member_partner_discovery FROM PUBLIC,anon,authenticated;
CREATE FUNCTION public.set_member_partner_discovery(p_owner uuid,p_enabled boolean,p_interest text DEFAULT '')
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $directory$
BEGIN
 IF p_owner IS NULL OR p_owner IS DISTINCT FROM auth.uid() OR p_enabled IS NULL
 THEN RAISE EXCEPTION 'Member account required' USING ERRCODE='42501'; END IF;
 IF NOT p_enabled THEN
   DELETE FROM public.member_partner_discovery WHERE user_id=p_owner;
   RETURN;
 END IF;
 IF NOT public.account_can_act(p_owner,false)
 OR NOT EXISTS(SELECT 1 FROM public.profiles p WHERE p.id=p_owner AND p.role='member')
 THEN RAISE EXCEPTION 'Member account required' USING ERRCODE='42501'; END IF;
 IF p_interest IS NULL OR p_interest NOT IN ('','strength','core','flexibility','endurance','functional','running','wellness')
 THEN RAISE EXCEPTION 'Choose a general fitness interest' USING ERRCODE='22023'; END IF;
 INSERT INTO public.member_partner_discovery(user_id,interest) VALUES(p_owner,p_interest)
 ON CONFLICT(user_id) DO UPDATE SET interest=excluded.interest,updated_at=now();
END;
$directory$;
CREATE FUNCTION public.read_member_partner_discovery(p_owner uuid)
RETURNS jsonb LANGUAGE sql STABLE SECURITY DEFINER SET search_path='' AS $directory$
 SELECT jsonb_build_object('interest',d.interest) FROM public.member_partner_discovery d
 WHERE d.user_id=p_owner AND p_owner=auth.uid() AND public.account_can_act(p_owner,false)
 AND EXISTS(SELECT 1 FROM public.profiles p WHERE p.id=p_owner AND p.role='member')
$directory$;
CREATE FUNCTION public.list_member_partner_candidates(p_owner uuid,p_query text DEFAULT '',p_page integer DEFAULT 0)
RETURNS TABLE(member_id uuid,display_name text,interest text)
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path='' AS $directory$
DECLARE own_interest text;
BEGIN
 IF p_owner IS NULL OR p_owner IS DISTINCT FROM auth.uid()
 OR NOT public.account_can_act(p_owner,false)
 OR NOT EXISTS(SELECT 1 FROM public.profiles p WHERE p.id=p_owner AND p.role='member')
 THEN RAISE EXCEPTION 'Member account required' USING ERRCODE='42501'; END IF;
 SELECT d.interest INTO own_interest FROM public.member_partner_discovery d WHERE d.user_id=p_owner;
 IF NOT FOUND THEN RETURN; END IF;
 IF p_query IS NULL OR char_length(p_query)>80 OR p_page IS NULL OR p_page NOT BETWEEN 0 AND 1000
 THEN RAISE EXCEPTION 'Invalid directory filters' USING ERRCODE='22023'; END IF;
 RETURN QUERY
 SELECT d.user_id,p.name,d.interest
 FROM public.member_partner_discovery d JOIN public.profiles p ON p.id=d.user_id
 WHERE d.user_id<>p_owner AND p.role='member' AND public.account_can_act(d.user_id,false)
 AND (p_query='' OR strpos(lower(p.name),lower(p_query))>0)
 AND NOT EXISTS(SELECT 1 FROM public.friendships f WHERE
   (f.user_id=p_owner AND f.friend_id=d.user_id) OR (f.user_id=d.user_id AND f.friend_id=p_owner))
 AND NOT EXISTS(SELECT 1 FROM public.friend_requests r WHERE
   (r.requester_id=p_owner AND r.recipient_id=d.user_id) OR (r.requester_id=d.user_id AND r.recipient_id=p_owner))
 AND NOT EXISTS(SELECT 1 FROM public.message_controls c WHERE c.blocked AND
   ((c.user_id=p_owner AND c.other_id=d.user_id) OR (c.user_id=d.user_id AND c.other_id=p_owner)))
 ORDER BY (own_interest<>'' AND own_interest=d.interest) DESC,p.name,d.user_id
 LIMIT 13 OFFSET p_page*12;
END;
$directory$;
REVOKE ALL ON FUNCTION public.set_member_partner_discovery(uuid,boolean,text),public.read_member_partner_discovery(uuid),public.list_member_partner_candidates(uuid,text,integer) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.set_member_partner_discovery(uuid,boolean,text),public.read_member_partner_discovery(uuid),public.list_member_partner_candidates(uuid,text,integer) TO authenticated;
COMMIT;
