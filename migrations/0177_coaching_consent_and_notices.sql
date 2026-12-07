BEGIN;
-- A block revokes all existing progress grants. Unblocking never restores consent.
CREATE FUNCTION tryumph_internal.revoke_all_blocked_coaching_scopes()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
BEGIN
 IF NEW.blocked THEN
  UPDATE public.coaching_relationships SET share_goal=false,share_workout_history=false,journal_scopes='{}',updated_at=now()
  WHERE ((member_id=NEW.user_id AND trainer_id=NEW.other_id) OR (member_id=NEW.other_id AND trainer_id=NEW.user_id))
  AND (share_goal OR share_workout_history OR cardinality(journal_scopes)>0);
 END IF;
 RETURN NULL;
END $$;
CREATE TRIGGER revoke_all_blocked_coaching_scopes AFTER INSERT OR UPDATE OF blocked ON public.message_controls
FOR EACH ROW EXECUTE FUNCTION tryumph_internal.revoke_all_blocked_coaching_scopes();
-- Reconcile previously blocked relationships without granting any new permission.
UPDATE public.coaching_relationships r SET share_goal=false,share_workout_history=false,journal_scopes='{}',updated_at=now()
WHERE (r.share_goal OR r.share_workout_history OR cardinality(r.journal_scopes)>0)
 AND EXISTS(SELECT 1 FROM public.message_controls c WHERE c.blocked AND ((c.user_id=r.member_id AND c.other_id=r.trainer_id) OR (c.user_id=r.trainer_id AND c.other_id=r.member_id)));

CREATE FUNCTION tryumph_internal.guard_coaching_scope_addition()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
BEGIN
 IF ((NEW.share_goal AND NOT OLD.share_goal) OR (NEW.share_workout_history AND NOT OLD.share_workout_history)
   OR NOT NEW.journal_scopes <@ OLD.journal_scopes)
 AND EXISTS(SELECT 1 FROM public.message_controls c WHERE c.blocked AND ((c.user_id=NEW.member_id AND c.other_id=NEW.trainer_id) OR (c.user_id=NEW.trainer_id AND c.other_id=NEW.member_id)))
 THEN RAISE EXCEPTION 'Coaching relationship unavailable'; END IF;
 RETURN NEW;
END $$;
CREATE TRIGGER guard_coaching_scope_addition BEFORE UPDATE OF share_goal,share_workout_history,journal_scopes ON public.coaching_relationships
FOR EACH ROW EXECUTE FUNCTION tryumph_internal.guard_coaching_scope_addition();

-- The existing creator notification preference and in-app channel are reused.
-- No private fitness information, message content, email or push is sent.
CREATE FUNCTION tryumph_internal.notify_coaching_relationship_transition()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
DECLARE recipient uuid; sender uuid; event text; body text; href text;
BEGIN
 IF TG_OP='UPDATE' THEN IF OLD.state=NEW.state THEN RETURN NULL; END IF; END IF;
 IF NEW.state='pending' THEN
  recipient:=NEW.trainer_id; sender:=NEW.member_id; event:='requested';
  body:='You have a new coaching relationship request.'; href:='/studio';
 ELSIF NEW.state='active' THEN
  recipient:=NEW.member_id; sender:=NEW.trainer_id; event:='accepted';
  body:='A trainer accepted your coaching relationship request. You decide what to share.'; href:='/account';
 ELSE RETURN NULL; END IF;
 IF NOT public.account_can_act(recipient,false) OR EXISTS(SELECT 1 FROM public.message_controls c WHERE
  ((c.user_id=recipient AND c.other_id=sender) AND (c.blocked OR c.muted)) OR
  ((c.user_id=sender AND c.other_id=recipient) AND c.blocked)) THEN RETURN NULL; END IF;
 -- Daily per-pair deduplication also bounds repeated withdraw/re-request notices.
 PERFORM public.creator_notify(recipient,'coaching-relationship:'||event||':'||sender::text||':'||current_date::text,body,href);
 RETURN NULL;
END $$;
CREATE TRIGGER notify_coaching_relationship_transition AFTER INSERT OR UPDATE OF state ON public.coaching_relationships
FOR EACH ROW EXECUTE FUNCTION tryumph_internal.notify_coaching_relationship_transition();

-- Account-bound wrappers prevent stale browser actions after a session switch.
CREATE FUNCTION public.list_coaching_permissions_for_account(p_owner uuid)
RETURNS TABLE(other_id uuid,other_name text,state text,shared_scopes text[])
LANGUAGE plpgsql STABLE SECURITY INVOKER SET search_path='' AS $$
BEGIN
 IF p_owner IS NULL OR p_owner IS DISTINCT FROM auth.uid() THEN RAISE EXCEPTION 'Expected coaching account required' USING ERRCODE='42501'; END IF;
 RETURN QUERY SELECT * FROM public.list_coaching_permissions();
END $$;
CREATE FUNCTION public.change_coaching_relationship_for_account(p_owner uuid,p_other uuid,p_action text)
RETURNS void LANGUAGE plpgsql SECURITY INVOKER SET search_path='' AS $$
BEGIN
 IF p_owner IS NULL OR p_owner IS DISTINCT FROM auth.uid() THEN RAISE EXCEPTION 'Expected coaching account required' USING ERRCODE='42501'; END IF;
 CASE p_action
 WHEN 'request' THEN PERFORM public.request_coaching_relationship(p_other);
 WHEN 'accept' THEN PERFORM public.accept_coaching_relationship(p_other);
 WHEN 'end' THEN PERFORM public.end_coaching_relationship(p_other);
 ELSE RAISE EXCEPTION 'Invalid coaching action'; END CASE;
END $$;
REVOKE ALL ON FUNCTION tryumph_internal.revoke_all_blocked_coaching_scopes(),tryumph_internal.guard_coaching_scope_addition(),tryumph_internal.notify_coaching_relationship_transition(),public.list_coaching_permissions_for_account(uuid),public.change_coaching_relationship_for_account(uuid,uuid,text) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.list_coaching_permissions_for_account(uuid),public.change_coaching_relationship_for_account(uuid,uuid,text) TO authenticated;
COMMIT;
