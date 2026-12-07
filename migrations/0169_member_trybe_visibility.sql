BEGIN;
-- Membership is never a permission to publish an affiliation. Explicit
-- per-group sharing is restricted to public member Trybes and mutual friends.
CREATE TABLE public.member_trybe_visibility (
 user_id uuid NOT NULL,
 trybe_id text NOT NULL REFERENCES public.trybes(id) ON DELETE CASCADE,
 PRIMARY KEY(user_id,trybe_id),
 FOREIGN KEY(user_id,trybe_id) REFERENCES public.trybe_memberships(user_id,trybe_id) ON DELETE CASCADE
);
ALTER TABLE public.member_trybe_visibility ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.member_trybe_visibility FROM PUBLIC,anon,authenticated;
CREATE FUNCTION public.list_my_trybe_visibility(p_owner uuid)
RETURNS TABLE(trybe_id text,name text,shared boolean)
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path='' AS $$
BEGIN
 IF p_owner IS NULL OR p_owner IS DISTINCT FROM auth.uid() OR NOT public.account_can_act(p_owner,false)
 OR NOT EXISTS(SELECT 1 FROM public.profiles p WHERE p.id=p_owner AND p.role='member')
 THEN RAISE EXCEPTION 'Member account required' USING ERRCODE='42501'; END IF;
 RETURN QUERY SELECT t.id,t.name,v.user_id IS NOT NULL FROM public.trybe_memberships m
 JOIN public.trybes t ON t.id=m.trybe_id
 LEFT JOIN public.member_trybe_visibility v ON v.user_id=m.user_id AND v.trybe_id=m.trybe_id
 WHERE m.user_id=p_owner AND t.kind='member' AND t.admission_mode='public'
 ORDER BY t.name,t.id;
END $$;
CREATE FUNCTION public.set_my_trybe_visibility(p_owner uuid,p_trybe text,p_share boolean)
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
BEGIN
 IF p_owner IS NULL OR p_owner IS DISTINCT FROM auth.uid() OR NOT public.account_can_act(p_owner,false)
 OR NOT EXISTS(SELECT 1 FROM public.profiles p WHERE p.id=p_owner AND p.role='member')
 THEN RAISE EXCEPTION 'Member account required' USING ERRCODE='42501'; END IF;
 IF p_share IS NULL THEN RAISE EXCEPTION 'Choose a visibility setting'; END IF;
 IF NOT p_share THEN DELETE FROM public.member_trybe_visibility WHERE user_id=p_owner AND trybe_id=p_trybe; RETURN; END IF;
 IF NOT EXISTS(SELECT 1 FROM public.trybe_memberships m JOIN public.trybes t ON t.id=m.trybe_id
 WHERE m.user_id=p_owner AND t.id=p_trybe AND t.kind='member' AND t.admission_mode='public')
 THEN RAISE EXCEPTION 'Public member Trybe membership required'; END IF;
 INSERT INTO public.member_trybe_visibility(user_id,trybe_id) VALUES(p_owner,p_trybe) ON CONFLICT DO NOTHING;
END $$;
CREATE FUNCTION public.read_friend_shared_trybes(p_viewer uuid,p_member uuid)
RETURNS TABLE(trybe_id text,name text)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path='' AS $$
 SELECT t.id,t.name FROM public.member_trybe_visibility v
 JOIN public.trybes t ON t.id=v.trybe_id
 JOIN public.trybe_memberships m ON m.user_id=v.user_id AND m.trybe_id=v.trybe_id
 WHERE p_viewer IS NOT NULL AND p_viewer=auth.uid() AND p_viewer<>p_member
 AND public.account_can_act(p_viewer,false) AND public.account_can_act(p_member,false)
 AND EXISTS(SELECT 1 FROM public.profiles p WHERE p.id=p_member AND p.role='member')
 AND v.user_id=p_member AND t.kind='member' AND t.admission_mode='public'
 AND EXISTS(SELECT 1 FROM public.friendships f WHERE f.user_id=p_viewer AND f.friend_id=p_member)
 AND EXISTS(SELECT 1 FROM public.friendships f WHERE f.user_id=p_member AND f.friend_id=p_viewer)
 AND NOT EXISTS(SELECT 1 FROM public.message_controls c WHERE c.blocked AND ((c.user_id=p_viewer AND c.other_id=p_member) OR (c.user_id=p_member AND c.other_id=p_viewer)))
 ORDER BY t.name,t.id;
$$;
-- A switch to a restricted community must invalidate prior sharing, including
-- if it is made public again later.
CREATE FUNCTION public.clear_restricted_trybe_visibility() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
BEGIN
 IF NEW.admission_mode<>'public' OR NEW.kind<>'member' THEN
 DELETE FROM public.member_trybe_visibility WHERE trybe_id=NEW.id;
 END IF;
 RETURN NEW;
END $$;
CREATE TRIGGER clear_restricted_trybe_visibility AFTER UPDATE OF admission_mode,kind ON public.trybes
FOR EACH ROW EXECUTE FUNCTION public.clear_restricted_trybe_visibility();
REVOKE ALL ON FUNCTION public.clear_restricted_trybe_visibility() FROM PUBLIC,anon,authenticated;
REVOKE ALL ON FUNCTION public.list_my_trybe_visibility(uuid),public.set_my_trybe_visibility(uuid,text,boolean),public.read_friend_shared_trybes(uuid,uuid) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.list_my_trybe_visibility(uuid),public.set_my_trybe_visibility(uuid,text,boolean),public.read_friend_shared_trybes(uuid,uuid) TO authenticated;
COMMIT;
