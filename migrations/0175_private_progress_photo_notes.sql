BEGIN;
-- Private annotations belong to the exact existing object, never a public profile.
CREATE TABLE public.member_progress_photo_annotations (
 owner_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
 photo_key text NOT NULL,
 note text NOT NULL DEFAULT '' CHECK (char_length(note)<=2000),
 measurement_kind text CHECK (measurement_kind IN ('weight_lb','weight_kg','waist_in','waist_cm')),
 measurement_value numeric(8,2),
 PRIMARY KEY(owner_id,photo_key),
 CHECK ((measurement_kind IS NULL AND measurement_value IS NULL) OR
 (measurement_kind IS NOT NULL AND measurement_value IS NOT NULL AND measurement_value>0 AND measurement_value<=2000))
);
ALTER TABLE public.member_progress_photo_annotations ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.member_progress_photo_annotations FROM PUBLIC,anon,authenticated;
GRANT SELECT,INSERT,UPDATE,DELETE ON public.member_progress_photo_annotations TO service_role;
CREATE FUNCTION public.save_private_progress_photo_annotation(p_owner uuid,p_photo_key text,p_note text,p_kind text,p_value numeric)
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path=public,pg_temp AS $$
BEGIN
 IF NOT EXISTS(SELECT 1 FROM profiles WHERE id=p_owner AND role='member') OR NOT account_can_act(p_owner,false) THEN
  RAISE EXCEPTION 'Member account required';
 END IF;
 -- Serialize against removal of the exact storage object, not merely a reused ID.
 PERFORM 1 FROM storage.objects WHERE bucket_id='member-progress-photos' AND name=p_owner::text||'/'||p_photo_key FOR UPDATE;
 IF NOT FOUND THEN RAISE EXCEPTION 'Private photo unavailable'; END IF;
 IF p_note IS NULL OR char_length(p_note)>2000 OR
   ((p_kind IS NULL)<>(p_value IS NULL)) OR
   (p_kind IS NOT NULL AND (p_kind NOT IN ('weight_lb','weight_kg','waist_in','waist_cm') OR p_value<=0 OR p_value>2000 OR p_value<>round(p_value,2))) THEN
  RAISE EXCEPTION 'Invalid photo annotation';
 END IF;
 IF btrim(p_note)='' AND p_kind IS NULL THEN
  DELETE FROM member_progress_photo_annotations WHERE owner_id=p_owner AND photo_key=p_photo_key;
 ELSE
  INSERT INTO member_progress_photo_annotations(owner_id,photo_key,note,measurement_kind,measurement_value)
  VALUES(p_owner,p_photo_key,btrim(p_note),p_kind,p_value)
  ON CONFLICT(owner_id,photo_key) DO UPDATE SET note=excluded.note,measurement_kind=excluded.measurement_kind,measurement_value=excluded.measurement_value;
 END IF;
END $$;
REVOKE ALL ON FUNCTION public.save_private_progress_photo_annotation(uuid,text,text,text,numeric) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.save_private_progress_photo_annotation(uuid,text,text,text,numeric) TO service_role;
CREATE FUNCTION public.remove_private_progress_photo_annotation() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path=public,pg_temp AS $$
BEGIN
 IF OLD.bucket_id='member-progress-photos' THEN
  DELETE FROM member_progress_photo_annotations WHERE owner_id=split_part(OLD.name,'/',1)::uuid AND photo_key=split_part(OLD.name,'/',2);
 END IF;
 RETURN OLD;
END $$;
REVOKE ALL ON FUNCTION public.remove_private_progress_photo_annotation() FROM PUBLIC,anon,authenticated;
CREATE TRIGGER cleanup_private_progress_photo_annotation AFTER DELETE ON storage.objects
FOR EACH ROW EXECUTE FUNCTION public.remove_private_progress_photo_annotation();
COMMIT;
