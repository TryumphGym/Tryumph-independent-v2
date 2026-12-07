BEGIN;
-- Grants bind one photo version to one mutually accepted coach. No inherited grants.
CREATE TABLE public.member_progress_photo_grants (
 member_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
 trainer_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
 photo_key text NOT NULL,
 object_id uuid NOT NULL,
 object_version text NOT NULL,
 PRIMARY KEY(member_id,trainer_id,photo_key),
 CHECK(member_id<>trainer_id)
);
ALTER TABLE public.member_progress_photo_grants ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.member_progress_photo_grants FROM PUBLIC,anon,authenticated;
GRANT SELECT,INSERT,UPDATE,DELETE ON public.member_progress_photo_grants TO service_role;
ALTER TABLE public.coaching_progress_access_log DROP CONSTRAINT coaching_progress_access_log_scope_check,
 ADD CONSTRAINT coaching_progress_access_log_scope_check CHECK(scope IN ('goal','workout_history','weight','body_measurement','strength','endurance','fitness_goals','progress_photo'));
CREATE FUNCTION public.private_photo_coach_allowed(p_member uuid,p_trainer uuid) RETURNS boolean
LANGUAGE sql STABLE SECURITY DEFINER SET search_path='' AS $$
 SELECT public.account_can_act(p_member,false) AND public.trainer_is_eligible(p_trainer,false)
 AND EXISTS(SELECT 1 FROM public.profiles WHERE id=p_member AND role='member')
 AND EXISTS(SELECT 1 FROM public.coaching_relationships WHERE member_id=p_member AND trainer_id=p_trainer AND state='active')
 AND NOT EXISTS(SELECT 1 FROM public.message_controls WHERE blocked AND ((user_id=p_member AND other_id=p_trainer) OR (user_id=p_trainer AND other_id=p_member)));
$$;
CREATE FUNCTION public.set_private_photo_grant(p_member uuid,p_trainer uuid,p_key text,p_enabled boolean) RETURNS void
LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
DECLARE obj record;
BEGIN
 IF p_member IS NULL OR p_trainer IS NULL OR p_key IS NULL OR p_enabled IS NULL THEN RAISE EXCEPTION 'Invalid photo permission'; END IF;
 IF NOT p_enabled THEN
  DELETE FROM public.member_progress_photo_grants WHERE member_id=p_member AND trainer_id=p_trainer AND photo_key=p_key;
  RETURN;
 END IF;
 PERFORM 1 FROM public.coaching_relationships WHERE member_id=p_member AND trainer_id=p_trainer AND state='active' FOR SHARE;
 IF NOT FOUND OR NOT public.private_photo_coach_allowed(p_member,p_trainer) THEN RAISE EXCEPTION 'Photo sharing unavailable'; END IF;
 SELECT id,version INTO obj FROM storage.objects WHERE bucket_id='member-progress-photos' AND name=p_member::text||'/'||p_key FOR SHARE;
 IF NOT FOUND OR obj.version IS NULL THEN RAISE EXCEPTION 'Private photo unavailable'; END IF;
 INSERT INTO public.member_progress_photo_grants(member_id,trainer_id,photo_key,object_id,object_version)
 VALUES(p_member,p_trainer,p_key,obj.id,obj.version)
 ON CONFLICT(member_id,trainer_id,photo_key) DO UPDATE SET object_id=excluded.object_id,object_version=excluded.object_version;
END $$;
CREATE FUNCTION public.list_private_photo_grants(p_member uuid,p_key text) RETURNS TABLE(trainer_id uuid,trainer_name text,shared boolean)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path='' AS $$
 SELECT r.trainer_id,p.name,EXISTS(SELECT 1 FROM public.member_progress_photo_grants g JOIN storage.objects o ON o.id=g.object_id AND o.version=g.object_version AND o.bucket_id='member-progress-photos' AND o.name=p_member::text||'/'||p_key WHERE g.member_id=p_member AND g.trainer_id=r.trainer_id AND g.photo_key=p_key)
 FROM public.coaching_relationships r JOIN public.profiles p ON p.id=r.trainer_id
 WHERE r.member_id=p_member AND r.state='active' AND (public.private_photo_coach_allowed(p_member,r.trainer_id) OR EXISTS(SELECT 1 FROM public.member_progress_photo_grants g WHERE g.member_id=p_member AND g.trainer_id=r.trainer_id AND g.photo_key=p_key)) ORDER BY p.name,r.trainer_id;
$$;
CREATE FUNCTION public.list_coach_private_photos(p_trainer uuid,p_member uuid) RETURNS TABLE(photo_key text)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path='' AS $$
 SELECT g.photo_key FROM public.member_progress_photo_grants g JOIN storage.objects o ON o.id=g.object_id AND o.version=g.object_version AND o.bucket_id='member-progress-photos' AND o.name=p_member::text||'/'||g.photo_key
 WHERE g.member_id=p_member AND g.trainer_id=p_trainer AND public.private_photo_coach_allowed(p_member,p_trainer) ORDER BY g.photo_key DESC;
$$;
CREATE FUNCTION public.authorize_coach_private_photo(p_trainer uuid,p_member uuid,p_key text,p_audit boolean) RETURNS text
LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
DECLARE version text;
BEGIN
 PERFORM 1 FROM public.coaching_relationships WHERE member_id=p_member AND trainer_id=p_trainer AND state='active' FOR SHARE;
 IF NOT FOUND OR NOT public.private_photo_coach_allowed(p_member,p_trainer) THEN RAISE EXCEPTION 'Private photo access denied'; END IF;
 SELECT g.object_version INTO version FROM public.member_progress_photo_grants g JOIN storage.objects o ON o.id=g.object_id AND o.version=g.object_version AND o.bucket_id='member-progress-photos' AND o.name=p_member::text||'/'||p_key
 WHERE g.member_id=p_member AND g.trainer_id=p_trainer AND g.photo_key=p_key FOR SHARE OF g,o;
 IF NOT FOUND THEN RAISE EXCEPTION 'Private photo access denied'; END IF;
 IF p_audit THEN INSERT INTO public.coaching_progress_access_log(member_id,trainer_id,scope) VALUES(p_member,p_trainer,'progress_photo'); END IF;
 RETURN version;
END $$;
CREATE FUNCTION public.revoke_private_photo_grants() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
BEGIN
 IF TG_TABLE_NAME='coaching_relationships' THEN
  IF NEW.state<>'active' THEN DELETE FROM public.member_progress_photo_grants WHERE member_id=NEW.member_id AND trainer_id=NEW.trainer_id; END IF;
 ELSIF TG_TABLE_NAME='message_controls' THEN
  IF NEW.blocked THEN
   PERFORM 1 FROM public.coaching_relationships WHERE (member_id=NEW.user_id AND trainer_id=NEW.other_id) OR (member_id=NEW.other_id AND trainer_id=NEW.user_id) FOR UPDATE;
   DELETE FROM public.member_progress_photo_grants WHERE (member_id=NEW.user_id AND trainer_id=NEW.other_id) OR (member_id=NEW.other_id AND trainer_id=NEW.user_id);
  END IF;
 ELSE
  IF OLD.bucket_id='member-progress-photos' THEN DELETE FROM public.member_progress_photo_grants WHERE object_id=OLD.id; END IF;
 END IF;
 RETURN NULL;
END $$;
CREATE TRIGGER revoke_photo_grants_on_relationship AFTER UPDATE OF state ON public.coaching_relationships FOR EACH ROW EXECUTE FUNCTION public.revoke_private_photo_grants();
CREATE TRIGGER revoke_photo_grants_on_block AFTER INSERT OR UPDATE OF blocked ON public.message_controls FOR EACH ROW EXECUTE FUNCTION public.revoke_private_photo_grants();
CREATE TRIGGER revoke_photo_grants_on_delete AFTER DELETE ON storage.objects FOR EACH ROW EXECUTE FUNCTION public.revoke_private_photo_grants();
REVOKE ALL ON FUNCTION public.private_photo_coach_allowed(uuid,uuid),public.set_private_photo_grant(uuid,uuid,text,boolean),public.list_private_photo_grants(uuid,text),public.list_coach_private_photos(uuid,uuid),public.authorize_coach_private_photo(uuid,uuid,text,boolean),public.revoke_private_photo_grants() FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.set_private_photo_grant(uuid,uuid,text,boolean),public.list_private_photo_grants(uuid,text),public.list_coach_private_photos(uuid,uuid),public.authorize_coach_private_photo(uuid,uuid,text,boolean) TO service_role;
COMMIT;
