BEGIN;
-- A per-reservation privacy veto can never grant access on its own.
CREATE TABLE public.member_live_privacy_overrides (
  user_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  session_id uuid NOT NULL REFERENCES public.live_sessions(id) ON DELETE CASCADE,
  PRIMARY KEY(user_id,session_id)
);
ALTER TABLE public.member_live_privacy_overrides ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.member_live_privacy_overrides FROM PUBLIC,anon,authenticated;
CREATE FUNCTION public.my_live_privacy_overrides(p_owner uuid)
RETURNS TABLE(session_id uuid)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path='' AS $privacy$
 SELECT o.session_id FROM public.member_live_privacy_overrides o
 WHERE o.user_id=p_owner AND p_owner=auth.uid()
 AND public.account_can_act(p_owner,false)
$privacy$;
CREATE FUNCTION public.set_my_live_reservation_private(p_owner uuid,p_session uuid,p_private boolean)
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $privacy$
BEGIN
 IF p_owner IS NULL OR p_owner IS DISTINCT FROM auth.uid() OR p_private IS NULL
 OR NOT public.account_can_act(p_owner,false)
 OR NOT EXISTS(SELECT 1 FROM public.profiles WHERE id=p_owner AND role='member')
 OR NOT EXISTS(SELECT 1 FROM public.live_room_access a JOIN public.live_sessions s ON s.id=a.session_id
 WHERE a.user_id=p_owner AND a.session_id=p_session AND a.status IN ('pending','paid')
 AND s.starts_at>=now() AND s.status IN ('scheduled','live'))
 THEN RAISE EXCEPTION 'Own upcoming reservation required' USING ERRCODE='42501'; END IF;
 IF p_private THEN
   INSERT INTO public.member_live_privacy_overrides(user_id,session_id) VALUES(p_owner,p_session) ON CONFLICT DO NOTHING;
 ELSE
   DELETE FROM public.member_live_privacy_overrides WHERE user_id=p_owner AND session_id=p_session;
 END IF;
END;
$privacy$;
REVOKE ALL ON FUNCTION public.my_live_privacy_overrides(uuid),public.set_my_live_reservation_private(uuid,uuid,boolean) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.my_live_privacy_overrides(uuid),public.set_my_live_reservation_private(uuid,uuid,boolean) TO authenticated;
CREATE OR REPLACE FUNCTION public.partner_reservations()
RETURNS TABLE(friend_id uuid,friend_name text,reservations jsonb)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path='' AS $privacy$
 SELECT f.friend_id,f.friend_name,coalesce((SELECT jsonb_agg(a.session_id ORDER BY s.starts_at,s.id)
 FROM public.live_room_access a JOIN public.live_sessions s ON s.id=a.session_id
 WHERE a.user_id=f.friend_id AND a.status IN ('pending','paid')
 AND s.status IN ('scheduled','live') AND s.starts_at>=now()
 AND NOT EXISTS(SELECT 1 FROM public.member_live_privacy_overrides o WHERE o.user_id=a.user_id AND o.session_id=a.session_id)),'[]'::jsonb)
 FROM public.friendships f
 JOIN public.friendships back ON back.user_id=f.friend_id AND back.friend_id=f.user_id AND back.partner
 JOIN public.profiles p ON p.id=f.friend_id AND p.role='member'
 JOIN public.notification_preferences sharing ON sharing.user_id=f.friend_id AND sharing.share_live_activity
 JOIN public.notification_preferences receiving ON receiving.user_id=auth.uid() AND receiving.friend_activity
 WHERE f.user_id=auth.uid() AND f.partner AND public.account_can_act(f.friend_id,false)
 AND public.account_can_act(auth.uid(),false)
 AND EXISTS(SELECT 1 FROM public.profiles actor WHERE actor.id=auth.uid() AND actor.role='member')
 AND NOT EXISTS(SELECT 1 FROM public.message_controls c WHERE c.blocked AND
 ((c.user_id=f.friend_id AND c.other_id=auth.uid()) OR (c.user_id=auth.uid() AND c.other_id=f.friend_id)))
$privacy$;
REVOKE ALL ON FUNCTION public.partner_reservations() FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.partner_reservations() TO authenticated;
COMMIT;
