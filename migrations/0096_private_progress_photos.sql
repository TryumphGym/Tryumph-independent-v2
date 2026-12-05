BEGIN;

INSERT INTO storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
VALUES ('member-progress-photos', 'member-progress-photos', false, 2097152, ARRAY['image/webp']);

-- Only the owner-scoped app server may use the private bucket. This also
-- prevents direct client signing and denies ordinary administrator access.
CREATE POLICY member_progress_photos_no_raw_reads ON storage.objects AS RESTRICTIVE
  FOR SELECT TO anon, authenticated USING (bucket_id <> 'member-progress-photos');
CREATE POLICY member_progress_photos_no_raw_uploads ON storage.objects AS RESTRICTIVE
  FOR INSERT TO anon, authenticated WITH CHECK (bucket_id <> 'member-progress-photos');
CREATE POLICY member_progress_photos_no_raw_updates ON storage.objects AS RESTRICTIVE
  FOR UPDATE TO anon, authenticated
  USING (bucket_id <> 'member-progress-photos') WITH CHECK (bucket_id <> 'member-progress-photos');
CREATE POLICY member_progress_photos_no_raw_deletes ON storage.objects AS RESTRICTIVE
  FOR DELETE TO anon, authenticated USING (bucket_id <> 'member-progress-photos');

CREATE FUNCTION public.guard_member_progress_photo_insert() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_temp AS $$
DECLARE member uuid;
BEGIN
  IF NEW.bucket_id <> 'member-progress-photos' THEN RETURN NEW; END IF;
  IF NEW.name !~ '^[0-9a-f-]{36}/[0-9]{4}-[0-9]{2}-[0-9]{2}_(front|side|back|unspecified)_[0-9a-f-]{36}\.webp$' THEN
    RAISE EXCEPTION 'Invalid private progress photo path';
  END IF;
  member := split_part(NEW.name, '/', 1)::uuid;
  IF NOT EXISTS (SELECT 1 FROM profiles p WHERE p.id = member AND p.role = 'member')
     OR NOT account_can_act(member, false) THEN
    RAISE EXCEPTION 'Member account required';
  END IF;

  -- An owner can retry or upload in two tabs without exceeding the quota.
  PERFORM pg_advisory_xact_lock(hashtextextended('member-progress-photo:' || member, 0));
  IF (SELECT count(*) FROM storage.objects
      WHERE bucket_id = 'member-progress-photos' AND name LIKE member::text || '/%') >= 24 THEN
    RAISE EXCEPTION 'Private progress photo limit reached';
  END IF;
  RETURN NEW;
END
$$;
REVOKE ALL ON FUNCTION public.guard_member_progress_photo_insert() FROM PUBLIC, anon, authenticated;

CREATE TRIGGER member_progress_photo_insert_guard
BEFORE INSERT ON storage.objects
FOR EACH ROW EXECUTE FUNCTION public.guard_member_progress_photo_insert();

COMMIT;
