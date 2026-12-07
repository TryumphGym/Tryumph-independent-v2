BEGIN;
-- Extend the existing voluntary directory; existing volunteers gain no new visibility.
ALTER TABLE public.member_partner_discovery ADD COLUMN username text CHECK(username IS NULL OR username ~ '^[a-z0-9_]{3,24}$'),
 ADD COLUMN suggest_connections boolean NOT NULL DEFAULT false;
CREATE UNIQUE INDEX member_partner_username_unique ON public.member_partner_discovery(username) WHERE username IS NOT NULL;
CREATE FUNCTION public.save_friend_discovery_profile(p_owner uuid,p_enabled boolean,p_interest text,p_username text,p_connections boolean)
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
DECLARE handle text:=nullif(lower(btrim(p_username)),'');
BEGIN
 IF p_owner IS NULL OR p_owner IS DISTINCT FROM auth.uid() OR p_enabled IS NULL THEN RAISE EXCEPTION 'Member account required' USING ERRCODE='42501'; END IF;
 IF NOT p_enabled THEN PERFORM public.set_member_partner_discovery(p_owner,false,''); RETURN; END IF;
 IF p_connections IS NULL OR (handle IS NOT NULL AND handle !~ '^[a-z0-9_]{3,24}$') THEN RAISE EXCEPTION 'Choose a valid optional username'; END IF;
 PERFORM public.set_member_partner_discovery(p_owner,true,p_interest);
 UPDATE public.member_partner_discovery SET username=handle,suggest_connections=p_connections WHERE user_id=p_owner;
END $$;
CREATE FUNCTION public.read_friend_discovery_profile(p_owner uuid) RETURNS jsonb
LANGUAGE sql STABLE SECURITY DEFINER SET search_path='' AS $$
 SELECT jsonb_build_object('interest',d.interest,'username',d.username,'connections',d.suggest_connections)
 FROM public.member_partner_discovery d WHERE d.user_id=p_owner AND p_owner=auth.uid() AND public.account_can_act(p_owner,false)
 AND EXISTS(SELECT 1 FROM public.profiles WHERE id=p_owner AND role='member')
$$;
CREATE FUNCTION public.list_friend_discovery_candidates(p_owner uuid,p_query text DEFAULT '',p_page integer DEFAULT 0,p_target uuid DEFAULT NULL)
RETURNS TABLE(member_id uuid,display_name text,interest text,username text,shared_public_trybe boolean,mutual_connection boolean)
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path='' AS $$
DECLARE own public.member_partner_discovery%ROWTYPE;
BEGIN
 IF p_owner IS NULL OR p_owner IS DISTINCT FROM auth.uid() OR NOT public.account_can_act(p_owner,false)
 OR NOT EXISTS(SELECT 1 FROM public.profiles WHERE id=p_owner AND role='member') THEN RAISE EXCEPTION 'Member account required' USING ERRCODE='42501'; END IF;
 IF p_query IS NULL OR char_length(p_query)>80 OR p_page IS NULL OR p_page NOT BETWEEN 0 AND 1000 THEN RAISE EXCEPTION 'Invalid directory filters'; END IF;
 SELECT * INTO own FROM public.member_partner_discovery WHERE user_id=p_owner;
 IF NOT FOUND THEN RETURN; END IF;
 RETURN QUERY
 WITH eligible AS (
 SELECT d.user_id,p.name,d.interest,d.username,d.suggest_connections
 FROM public.member_partner_discovery d JOIN public.profiles p ON p.id=d.user_id
 WHERE d.user_id<>p_owner AND p.role='member' AND public.account_can_act(d.user_id,false)
 AND (p_target IS NULL OR d.user_id=p_target)
 AND (p_query='' OR strpos(lower(p.name),lower(btrim(p_query)))>0 OR (d.username IS NOT NULL AND strpos(d.username,lower(ltrim(btrim(p_query),'@')))>0 AND ltrim(btrim(p_query),'@')<>''))
 AND NOT EXISTS(SELECT 1 FROM public.friendships f WHERE (f.user_id=p_owner AND f.friend_id=d.user_id) OR (f.user_id=d.user_id AND f.friend_id=p_owner))
 AND NOT EXISTS(SELECT 1 FROM public.friend_requests r WHERE (r.requester_id=p_owner AND r.recipient_id=d.user_id) OR (r.recipient_id=p_owner AND r.requester_id=d.user_id))
 AND NOT EXISTS(SELECT 1 FROM public.message_controls c WHERE c.blocked AND ((c.user_id=p_owner AND c.other_id=d.user_id) OR (c.user_id=d.user_id AND c.other_id=p_owner)))
 ), matched AS (
 SELECT e.*,
 (own.suggest_connections AND e.suggest_connections AND EXISTS(
 SELECT 1 FROM public.trybe_memberships a JOIN public.trybe_memberships b ON a.trybe_id=b.trybe_id
 JOIN public.trybes t ON t.id=a.trybe_id WHERE a.user_id=p_owner AND b.user_id=e.user_id AND t.kind='member' AND t.admission_mode='public'
 )) AS shared_group,
 (own.suggest_connections AND e.suggest_connections AND EXISTS(
 SELECT 1 FROM public.friendships a
 JOIN public.friendships ar ON ar.user_id=a.friend_id AND ar.friend_id=p_owner
 JOIN public.friendships b ON b.user_id=e.user_id AND b.friend_id=a.friend_id
 JOIN public.friendships br ON br.user_id=a.friend_id AND br.friend_id=e.user_id
 JOIN public.member_partner_discovery third ON third.user_id=a.friend_id AND third.suggest_connections
 JOIN public.profiles third_profile ON third_profile.id=third.user_id AND third_profile.role='member'
 WHERE a.user_id=p_owner AND public.account_can_act(third.user_id,false)
 AND NOT EXISTS(SELECT 1 FROM public.message_controls c WHERE c.blocked AND ((c.user_id=third.user_id AND c.other_id IN(p_owner,e.user_id)) OR (c.other_id=third.user_id AND c.user_id IN(p_owner,e.user_id))))
 )) AS shared_friend
 FROM eligible e
 )
 SELECT m.user_id,m.name,m.interest,m.username,m.shared_group,m.shared_friend FROM matched m
 ORDER BY m.shared_friend DESC,m.shared_group DESC,(own.interest<>'' AND own.interest=m.interest) DESC,m.name,m.user_id LIMIT 13 OFFSET p_page*12;
END $$;
REVOKE ALL ON FUNCTION public.save_friend_discovery_profile(uuid,boolean,text,text,boolean),public.read_friend_discovery_profile(uuid),public.list_friend_discovery_candidates(uuid,text,integer,uuid) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.save_friend_discovery_profile(uuid,boolean,text,text,boolean),public.read_friend_discovery_profile(uuid),public.list_friend_discovery_candidates(uuid,text,integer,uuid) TO authenticated;
COMMIT;
