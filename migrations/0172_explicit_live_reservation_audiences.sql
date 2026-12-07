BEGIN;
-- Deliberate, individually revocable reservation audiences. Private bookings,
-- subscriber-only classes, payments and health data never enter these views.
CREATE TABLE public.member_live_friend_shares (
 member_id uuid NOT NULL,session_id uuid NOT NULL,friend_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
 PRIMARY KEY(member_id,session_id,friend_id),
 FOREIGN KEY(session_id,member_id) REFERENCES public.live_room_access(session_id,user_id) ON DELETE CASCADE,
 FOREIGN KEY(member_id,friend_id) REFERENCES public.friendships(user_id,friend_id) ON DELETE CASCADE
);
CREATE TABLE public.member_live_trybe_shares (
 member_id uuid NOT NULL,session_id uuid NOT NULL,trybe_id text NOT NULL REFERENCES public.trybes(id) ON DELETE CASCADE,
 PRIMARY KEY(member_id,session_id,trybe_id),
 FOREIGN KEY(session_id,member_id) REFERENCES public.live_room_access(session_id,user_id) ON DELETE CASCADE,
 FOREIGN KEY(member_id,trybe_id) REFERENCES public.trybe_memberships(user_id,trybe_id) ON DELETE CASCADE
);
ALTER TABLE public.member_live_friend_shares ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.member_live_trybe_shares ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.member_live_friend_shares,public.member_live_trybe_shares FROM PUBLIC,anon,authenticated;
CREATE FUNCTION public.member_live_share_eligible(p_owner uuid,p_session uuid)
RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path='' AS $$
 SELECT EXISTS(SELECT 1 FROM public.live_room_access a JOIN public.discoverable_lives l ON l.id=a.session_id
 WHERE a.user_id=p_owner AND a.session_id=p_session AND a.status IN ('pending','paid')
 AND l.session_type='scheduled' AND l.status='scheduled' AND l.starts_at>now())
 AND NOT EXISTS(SELECT 1 FROM public.member_live_privacy_overrides o WHERE o.user_id=p_owner AND o.session_id=p_session)
 AND public.account_can_act(p_owner,false)
 AND EXISTS(SELECT 1 FROM public.profiles p WHERE p.id=p_owner AND p.role='member');
$$;
CREATE FUNCTION public.member_live_friend_eligible(a uuid,b uuid)
RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path='' AS $$
 SELECT a<>b AND public.account_can_act(a,false) AND public.account_can_act(b,false)
 AND EXISTS(SELECT 1 FROM public.profiles p WHERE p.id=b AND p.role='member')
 AND EXISTS(SELECT 1 FROM public.friendships f WHERE f.user_id=a AND f.friend_id=b)
 AND EXISTS(SELECT 1 FROM public.friendships f WHERE f.user_id=b AND f.friend_id=a)
 AND NOT EXISTS(SELECT 1 FROM public.message_controls c WHERE c.blocked AND ((c.user_id=a AND c.other_id=b) OR (c.user_id=b AND c.other_id=a)));
$$;
CREATE FUNCTION public.my_live_share_options(p_owner uuid,p_session uuid)
RETURNS TABLE(audience text,target text,label text,shared boolean)
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path='' AS $$
BEGIN
 IF p_owner IS NULL OR p_owner IS DISTINCT FROM auth.uid() OR NOT public.member_live_share_eligible(p_owner,p_session) THEN RETURN; END IF;
 RETURN QUERY
 SELECT 'friend'::text,f.friend_id::text,p.name,EXISTS(SELECT 1 FROM public.member_live_friend_shares s WHERE s.member_id=p_owner AND s.session_id=p_session AND s.friend_id=f.friend_id)
 FROM public.friendships f JOIN public.profiles p ON p.id=f.friend_id
 WHERE f.user_id=p_owner AND public.member_live_friend_eligible(p_owner,f.friend_id)
 UNION ALL
 SELECT 'trybe',t.id,t.name,EXISTS(SELECT 1 FROM public.member_live_trybe_shares s WHERE s.member_id=p_owner AND s.session_id=p_session AND s.trybe_id=t.id)
 FROM public.trybe_memberships m JOIN public.trybes t ON t.id=m.trybe_id WHERE m.user_id=p_owner AND t.kind='member'
 ORDER BY 1,3,2;
END;
$$;
CREATE FUNCTION public.set_my_live_share(p_owner uuid,p_session uuid,p_audience text,p_target text,p_share boolean)
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
BEGIN
 IF p_owner IS NULL OR p_owner IS DISTINCT FROM auth.uid() OR p_share IS NULL OR p_audience IS NULL OR p_audience NOT IN ('friend','trybe') OR p_target IS NULL
 OR NOT public.account_can_act(p_owner,false)
 OR NOT EXISTS(SELECT 1 FROM public.profiles WHERE id=p_owner AND role='member')
 THEN RAISE EXCEPTION 'Own reservation and valid audience required' USING ERRCODE='42501'; END IF;
 IF NOT p_share THEN
  IF p_audience='friend' THEN DELETE FROM public.member_live_friend_shares WHERE member_id=p_owner AND session_id=p_session AND friend_id::text=p_target;
  ELSE DELETE FROM public.member_live_trybe_shares WHERE member_id=p_owner AND session_id=p_session AND trybe_id=p_target; END IF;
  RETURN;
 END IF;
 -- Serialize against cancellation, private veto and audience removal.
 PERFORM 1 FROM public.live_room_access WHERE session_id=p_session AND user_id=p_owner FOR UPDATE;
 IF NOT public.member_live_share_eligible(p_owner,p_session) THEN RAISE EXCEPTION 'Own upcoming public reservation required'; END IF;
 IF p_audience='friend' THEN
  PERFORM 1 FROM public.friendships f WHERE (f.user_id=p_owner AND f.friend_id::text=p_target) OR (f.friend_id=p_owner AND f.user_id::text=p_target) ORDER BY f.user_id,f.friend_id FOR UPDATE;
  IF NOT EXISTS(SELECT 1 FROM public.friendships f WHERE f.user_id=p_owner AND f.friend_id::text=p_target AND public.member_live_friend_eligible(p_owner,f.friend_id)) THEN RAISE EXCEPTION 'Accepted unblocked friend required'; END IF;
  INSERT INTO public.member_live_friend_shares VALUES(p_owner,p_session,p_target::uuid) ON CONFLICT DO NOTHING;
 ELSE
  IF NOT EXISTS(SELECT 1 FROM public.trybe_memberships m JOIN public.trybes t ON t.id=m.trybe_id WHERE m.user_id=p_owner AND m.trybe_id=p_target AND t.kind='member') THEN RAISE EXCEPTION 'Joined member Trybe required'; END IF;
  INSERT INTO public.member_live_trybe_shares VALUES(p_owner,p_session,p_target) ON CONFLICT DO NOTHING;
 END IF;
END;
$$;
CREATE FUNCTION public.read_shared_live_reservations(p_viewer uuid,p_trybe text DEFAULT NULL)
RETURNS TABLE(session_id uuid,title text,starts_at timestamptz,member_name text)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path='' AS $$
 WITH eligible AS (
 SELECT s.member_id,s.session_id FROM public.member_live_friend_shares s WHERE p_trybe IS NULL AND s.friend_id=p_viewer AND public.member_live_friend_eligible(s.member_id,p_viewer)
 UNION
 SELECT s.member_id,s.session_id FROM public.member_live_trybe_shares s JOIN public.trybes t ON t.id=s.trybe_id
 WHERE p_trybe IS NOT NULL AND s.trybe_id=p_trybe AND t.kind='member'
 AND EXISTS(SELECT 1 FROM public.trybe_memberships m WHERE m.user_id=p_viewer AND m.trybe_id=p_trybe)
 AND NOT EXISTS(SELECT 1 FROM public.message_controls c WHERE c.blocked AND ((c.user_id=s.member_id AND c.other_id=p_viewer) OR (c.user_id=p_viewer AND c.other_id=s.member_id)))
 )
 SELECT e.session_id,l.title,l.starts_at,p.name FROM eligible e JOIN public.discoverable_lives l ON l.id=e.session_id JOIN public.profiles p ON p.id=e.member_id
 WHERE p_viewer=auth.uid() AND public.account_can_act(p_viewer,false)
 AND public.member_live_share_eligible(e.member_id,e.session_id)
 ORDER BY l.starts_at,e.session_id,e.member_id LIMIT 100;
$$;
CREATE FUNCTION public.clear_member_live_shares() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
DECLARE member uuid;session uuid;
BEGIN
 IF TG_TABLE_NAME='member_live_privacy_overrides' THEN
  member:=NEW.user_id;session:=NEW.session_id;
  PERFORM 1 FROM public.live_room_access WHERE user_id=member AND session_id=session FOR UPDATE;
 ELSIF TG_TABLE_NAME='live_room_access' THEN
  IF NEW.status IN ('pending','paid') THEN RETURN NEW; END IF;
  member:=NEW.user_id;session:=NEW.session_id;
 ELSE
  IF NEW.status='scheduled' AND NEW.session_type='scheduled' AND NEW.starts_at=OLD.starts_at THEN RETURN NEW; END IF;
  DELETE FROM public.member_live_friend_shares WHERE session_id=NEW.id;
  DELETE FROM public.member_live_trybe_shares WHERE session_id=NEW.id;
  RETURN NEW;
 END IF;
 DELETE FROM public.member_live_friend_shares WHERE member_id=member AND session_id=session;
 DELETE FROM public.member_live_trybe_shares WHERE member_id=member AND session_id=session;
 RETURN NEW;
END;
$$;
CREATE TRIGGER clear_live_shares_on_private AFTER INSERT ON public.member_live_privacy_overrides FOR EACH ROW EXECUTE FUNCTION public.clear_member_live_shares();
CREATE TRIGGER clear_live_shares_on_cancel AFTER UPDATE OF status ON public.live_room_access FOR EACH ROW EXECUTE FUNCTION public.clear_member_live_shares();
CREATE TRIGGER clear_live_shares_on_class_change AFTER UPDATE OF status,starts_at,session_type ON public.live_sessions FOR EACH ROW EXECUTE FUNCTION public.clear_member_live_shares();
CREATE FUNCTION public.clear_blocked_live_friend_shares() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
BEGIN
 IF NEW.blocked THEN
  PERFORM 1 FROM public.friendships f WHERE (f.user_id=NEW.user_id AND f.friend_id=NEW.other_id) OR (f.user_id=NEW.other_id AND f.friend_id=NEW.user_id) ORDER BY f.user_id,f.friend_id FOR UPDATE;
  DELETE FROM public.member_live_friend_shares WHERE (member_id=NEW.user_id AND friend_id=NEW.other_id) OR (member_id=NEW.other_id AND friend_id=NEW.user_id);
 END IF;
 RETURN NEW;
END;
$$;
CREATE TRIGGER clear_live_shares_on_block AFTER INSERT OR UPDATE OF blocked ON public.message_controls FOR EACH ROW EXECUTE FUNCTION public.clear_blocked_live_friend_shares();
CREATE FUNCTION public.clear_reciprocal_live_friend_shares() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
BEGIN
 DELETE FROM public.member_live_friend_shares WHERE member_id=OLD.friend_id AND friend_id=OLD.user_id;
 RETURN OLD;
END;
$$;
CREATE TRIGGER clear_live_shares_on_unfriend AFTER DELETE ON public.friendships FOR EACH ROW EXECUTE FUNCTION public.clear_reciprocal_live_friend_shares();
REVOKE ALL ON FUNCTION public.member_live_share_eligible(uuid,uuid),public.member_live_friend_eligible(uuid,uuid),public.clear_member_live_shares(),public.clear_blocked_live_friend_shares(),public.clear_reciprocal_live_friend_shares(),public.my_live_share_options(uuid,uuid),public.set_my_live_share(uuid,uuid,text,text,boolean),public.read_shared_live_reservations(uuid,text) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.my_live_share_options(uuid,uuid),public.set_my_live_share(uuid,uuid,text,text,boolean),public.read_shared_live_reservations(uuid,text) TO authenticated;
COMMIT;
