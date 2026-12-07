BEGIN;
-- Deliberately authored, revocable partner-facing goal summaries. Never
-- publish or copy a member's underlying goals, measurements or health records.
CREATE TABLE public.member_partner_goal_shares (
 member_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
 partner_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
 summary text NOT NULL CHECK(char_length(btrim(summary)) BETWEEN 1 AND 300),
 updated_at timestamptz NOT NULL DEFAULT now(),
 PRIMARY KEY(member_id,partner_id),
 CHECK(member_id<>partner_id)
);
ALTER TABLE public.member_partner_goal_shares ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.member_partner_goal_shares FROM PUBLIC,anon,authenticated;

CREATE FUNCTION public.set_member_partner_goal(p_owner uuid,p_partner uuid,p_summary text)
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $goal$
BEGIN
 IF p_owner IS NULL OR p_owner IS DISTINCT FROM auth.uid() OR p_partner IS NULL OR p_partner=p_owner
 THEN RAISE EXCEPTION 'Member and partner required' USING ERRCODE='42501'; END IF;
 IF p_summary IS NULL THEN
  DELETE FROM public.member_partner_goal_shares WHERE member_id=p_owner AND partner_id=p_partner;
  RETURN;
 END IF;
 PERFORM 1 FROM public.friendships f
 WHERE (f.user_id=p_owner AND f.friend_id=p_partner) OR (f.user_id=p_partner AND f.friend_id=p_owner)
 ORDER BY f.user_id,f.friend_id FOR SHARE;
 IF NOT EXISTS(SELECT 1 FROM public.member_calendar_partners() p WHERE p.partner_id=p_partner)
 THEN RAISE EXCEPTION 'Mutual accountability partner required' USING ERRCODE='42501'; END IF;
 IF char_length(btrim(p_summary)) NOT BETWEEN 1 AND 300
 THEN RAISE EXCEPTION 'Enter a goal summary of 1–300 characters' USING ERRCODE='22023'; END IF;
 INSERT INTO public.member_partner_goal_shares(member_id,partner_id,summary) VALUES(p_owner,p_partner,btrim(p_summary))
 ON CONFLICT(member_id,partner_id) DO UPDATE SET summary=excluded.summary,updated_at=now();
END;
$goal$;

CREATE FUNCTION public.list_member_partner_goals(p_owner uuid)
RETURNS TABLE(partner_id uuid,partner_name text,outgoing boolean,summary text,updated_at timestamptz)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path='' AS $goal$
 SELECT p.partner_id,p.partner_name,true,g.summary,g.updated_at
 FROM public.member_calendar_partners() p JOIN public.member_partner_goal_shares g
 ON g.member_id=p_owner AND g.partner_id=p.partner_id
 WHERE p_owner=auth.uid()
 UNION ALL
 SELECT p.partner_id,p.partner_name,false,g.summary,g.updated_at
 FROM public.member_calendar_partners() p JOIN public.member_partner_goal_shares g
 ON g.member_id=p.partner_id AND g.partner_id=p_owner
 WHERE p_owner=auth.uid()
$goal$;

-- Reuse the established relationship locks and revocation triggers, so old
-- summaries cannot reappear merely because a relationship is later restored.
CREATE OR REPLACE FUNCTION public.revoke_calendar_friend_shares() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $goal$
BEGIN
 IF TG_OP='DELETE' OR (OLD.partner AND NOT NEW.partner) THEN
   DELETE FROM public.member_calendar_shares
   WHERE (member_id=OLD.user_id AND partner_id=OLD.friend_id) OR (member_id=OLD.friend_id AND partner_id=OLD.user_id);
   UPDATE public.member_workout_invitations SET state='withdrawn'
   WHERE state<>'withdrawn' AND ((sender_id=OLD.user_id AND recipient_id=OLD.friend_id)
   OR (sender_id=OLD.friend_id AND recipient_id=OLD.user_id));
   DELETE FROM public.member_partner_goal_shares
   WHERE (member_id=OLD.user_id AND partner_id=OLD.friend_id) OR (member_id=OLD.friend_id AND partner_id=OLD.user_id);
 END IF;
 RETURN NULL;
END;
$goal$;
CREATE OR REPLACE FUNCTION public.revoke_calendar_blocked_shares() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $goal$
BEGIN
 IF NEW.blocked THEN
   PERFORM 1 FROM public.friendships
   WHERE (user_id=NEW.user_id AND friend_id=NEW.other_id) OR (user_id=NEW.other_id AND friend_id=NEW.user_id)
   ORDER BY user_id,friend_id FOR UPDATE;
   DELETE FROM public.member_calendar_shares
   WHERE (member_id=NEW.user_id AND partner_id=NEW.other_id) OR (member_id=NEW.other_id AND partner_id=NEW.user_id);
   UPDATE public.member_workout_invitations SET state='withdrawn'
   WHERE state<>'withdrawn' AND ((sender_id=NEW.user_id AND recipient_id=NEW.other_id)
   OR (sender_id=NEW.other_id AND recipient_id=NEW.user_id));
   DELETE FROM public.member_partner_goal_shares
   WHERE (member_id=NEW.user_id AND partner_id=NEW.other_id) OR (member_id=NEW.other_id AND partner_id=NEW.user_id);
 END IF;
 RETURN NULL;
END;
$goal$;
REVOKE ALL ON FUNCTION public.set_member_partner_goal(uuid,uuid,text),public.list_member_partner_goals(uuid),public.revoke_calendar_friend_shares(),public.revoke_calendar_blocked_shares() FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.set_member_partner_goal(uuid,uuid,text),public.list_member_partner_goals(uuid) TO authenticated;
COMMIT;
