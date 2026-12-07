BEGIN;
-- Preserve existing signatures for deployed clients. New account-bound entry
-- points refuse a session that no longer matches the initiating UI account.
CREATE FUNCTION public.member_workout_invitation_inbox(p_owner uuid)
RETURNS TABLE(id uuid,workout_id uuid,workout_title text,partner_name text,incoming boolean,state text,created_at timestamptz)
LANGUAGE plpgsql STABLE SECURITY INVOKER SET search_path='' AS $$
BEGIN
 IF p_owner IS NULL OR p_owner IS DISTINCT FROM auth.uid() THEN
   RAISE EXCEPTION 'Expected account required' USING ERRCODE='42501';
 END IF;
 RETURN QUERY SELECT * FROM public.list_member_workout_invitations();
END;
$$;
CREATE FUNCTION public.member_workout_invitation_send(p_owner uuid,p_partner uuid,p_workout uuid)
RETURNS void LANGUAGE plpgsql SECURITY INVOKER SET search_path='' AS $$
BEGIN
 IF p_owner IS NULL OR p_owner IS DISTINCT FROM auth.uid() THEN
   RAISE EXCEPTION 'Expected account required' USING ERRCODE='42501';
 END IF;
 PERFORM public.send_member_workout_invitation(p_partner,p_workout);
END;
$$;
CREATE FUNCTION public.member_workout_invitation_respond(p_owner uuid,p_invite uuid,p_accept boolean,p_starts_at timestamptz DEFAULT NULL)
RETURNS void LANGUAGE plpgsql SECURITY INVOKER SET search_path='' AS $$
BEGIN
 IF p_owner IS NULL OR p_owner IS DISTINCT FROM auth.uid() THEN
   RAISE EXCEPTION 'Expected account required' USING ERRCODE='42501';
 END IF;
 PERFORM public.respond_member_workout_invitation(p_invite,p_accept,p_starts_at);
END;
$$;
CREATE FUNCTION public.member_workout_invitation_withdraw(p_owner uuid,p_invite uuid)
RETURNS void LANGUAGE plpgsql SECURITY INVOKER SET search_path='' AS $$
BEGIN
 IF p_owner IS NULL OR p_owner IS DISTINCT FROM auth.uid() THEN
   RAISE EXCEPTION 'Expected account required' USING ERRCODE='42501';
 END IF;
 PERFORM public.withdraw_member_workout_invitation(p_invite);
END;
$$;
CREATE FUNCTION public.account_deletion_receipt(p_account uuid)
RETURNS TABLE(case_id uuid,requested_at timestamptz,review_state text)
LANGUAGE plpgsql STABLE SECURITY INVOKER SET search_path='' AS $$
BEGIN
 IF p_account IS NULL OR p_account IS DISTINCT FROM auth.uid() THEN
   RAISE EXCEPTION 'Expected account required' USING ERRCODE='42501';
 END IF;
 RETURN QUERY SELECT * FROM public.my_account_deletion_case();
END;
$$;
REVOKE ALL ON FUNCTION public.member_workout_invitation_inbox(uuid),
 public.member_workout_invitation_send(uuid,uuid,uuid),
 public.member_workout_invitation_respond(uuid,uuid,boolean,timestamptz),
 public.member_workout_invitation_withdraw(uuid,uuid),
 public.account_deletion_receipt(uuid) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.member_workout_invitation_inbox(uuid),
 public.member_workout_invitation_send(uuid,uuid,uuid),
 public.member_workout_invitation_respond(uuid,uuid,boolean,timestamptz),
 public.member_workout_invitation_withdraw(uuid,uuid),
 public.account_deletion_receipt(uuid) TO authenticated;
COMMIT;
