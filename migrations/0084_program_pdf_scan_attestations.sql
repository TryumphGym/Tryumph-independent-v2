BEGIN;

CREATE TABLE public.program_pdf_scans (
  asset_id uuid PRIMARY KEY REFERENCES public.program_assets(id),
  object_id uuid NOT NULL,
  object_version text NOT NULL CHECK (length(object_version) BETWEEN 1 AND 200),
  sha256 text CHECK (sha256 ~ '^[0-9a-f]{64}$'),
  decision text NOT NULL CHECK (decision IN ('clean', 'rejected', 'error')),
  clamav_version text CHECK (length(clamav_version) BETWEEN 1 AND 100),
  definition_version text CHECK (length(definition_version) BETWEEN 1 AND 100),
  definition_built_at timestamptz,
  scanned_at timestamptz NOT NULL,
  qpdf_version text CHECK (length(qpdf_version) BETWEEN 1 AND 100),
  CHECK (decision <> 'clean' OR (
    sha256 IS NOT NULL AND clamav_version IS NOT NULL AND definition_version IS NOT NULL
    AND definition_built_at IS NOT NULL AND qpdf_version IS NOT NULL
  ))
);
ALTER TABLE public.program_pdf_scans ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.program_pdf_scans FROM PUBLIC, anon, authenticated, service_role;

ALTER TABLE public.program_assets
  ADD COLUMN approved_pdf_object_id uuid,
  ADD COLUMN approved_pdf_object_version text,
  ADD COLUMN approved_pdf_sha256 text;

-- Scanner callers download an identified object privately, then submit the
-- digest and scan metadata. The database rechecks the object version.
CREATE FUNCTION public.program_pdf_scan_source(p_asset uuid)
RETURNS TABLE(path text, object_id uuid, object_version text)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public, pg_temp AS $$
  SELECT a.path, o.id, o.version
  FROM program_assets a
  JOIN storage.objects o ON o.bucket_id = 'program-downloads' AND o.name = a.path
  WHERE a.id = p_asset AND length(o.version) BETWEEN 1 AND 200
$$;

CREATE FUNCTION public.record_program_pdf_scan(
  p_asset uuid, p_object_id uuid, p_object_version text, p_report jsonb
) RETURNS void
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_temp AS $$
DECLARE
  scan_time timestamptz := (p_report->>'scanned_at')::timestamptz;
  built_at timestamptz := (p_report->>'definition_built_at')::timestamptz;
  scanned_path text;
BEGIN
  SELECT a.path INTO scanned_path
  FROM program_assets a
  JOIN storage.objects o ON o.bucket_id = 'program-downloads' AND o.name = a.path
  WHERE a.id = p_asset AND o.id = p_object_id AND o.version = p_object_version
  FOR UPDATE OF a;
  IF scanned_path IS NULL THEN
    RAISE EXCEPTION 'PDF Storage object version does not match';
  END IF;
  IF scan_time IS NULL OR scan_time > now() + interval '2 minutes'
     OR scan_time < now() - interval '24 hours' OR (
       p_report->>'decision' = 'clean' AND (
         built_at IS NULL OR built_at > scan_time OR scan_time - built_at > interval '48 hours'
       )
     ) THEN
    RAISE EXCEPTION 'Fresh PDF scan and antivirus definitions required';
  END IF;
  INSERT INTO program_pdf_scans (
    asset_id, object_id, object_version, sha256, decision, clamav_version,
    definition_version, definition_built_at, scanned_at, qpdf_version
  ) VALUES (
    p_asset, p_object_id, p_object_version, p_report->>'sha256', p_report->>'decision',
    p_report->>'clamav_version', p_report->>'definition_version', built_at,
    scan_time, p_report->>'qpdf_version'
  )
  ON CONFLICT (asset_id) DO UPDATE SET
    object_id = excluded.object_id, object_version = excluded.object_version,
    sha256 = excluded.sha256, decision = excluded.decision,
    clamav_version = excluded.clamav_version, definition_version = excluded.definition_version,
    definition_built_at = excluded.definition_built_at, scanned_at = excluded.scanned_at,
    qpdf_version = excluded.qpdf_version
  WHERE program_pdf_scans.scanned_at < excluded.scanned_at
     OR (program_pdf_scans.scanned_at = excluded.scanned_at
         AND program_pdf_scans.decision = 'clean' AND excluded.decision <> 'clean');
END
$$;

CREATE FUNCTION public.current_clean_program_pdf(p_asset uuid)
RETURNS SETOF public.program_pdf_scans
LANGUAGE sql STABLE SET search_path = public, pg_temp AS $$
  SELECT s.*
  FROM program_pdf_scans s
  JOIN program_assets a ON a.id = s.asset_id
  JOIN storage.objects o ON o.bucket_id = 'program-downloads' AND o.name = a.path
    AND o.id = s.object_id AND o.version = s.object_version
  WHERE s.asset_id = p_asset AND s.decision = 'clean'
$$;

CREATE FUNCTION public.program_pdf_delivery_ready(p_asset uuid) RETURNS boolean
LANGUAGE sql STABLE SET search_path = public, pg_temp AS $$
  SELECT EXISTS (
    SELECT 1 FROM program_assets a
    JOIN current_clean_program_pdf(p_asset) s ON s.asset_id = a.id
      AND a.approved_pdf_object_id = s.object_id
      AND a.approved_pdf_object_version = s.object_version
      AND a.approved_pdf_sha256 = s.sha256
    WHERE a.id = p_asset AND a.review_status = 'approved'
  )
$$;

CREATE FUNCTION public.program_edition_pdfs_ready(p_edition uuid) RETURNS boolean
LANGUAGE sql STABLE SET search_path = public, pg_temp AS $$
  SELECT NOT EXISTS (
    SELECT 1 FROM program_edition_assets l
    WHERE l.edition_id = p_edition AND NOT program_pdf_delivery_ready(l.asset_id)
  )
$$;

CREATE FUNCTION public.require_clean_program_pdf_review() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_temp AS $$
DECLARE scan program_pdf_scans%ROWTYPE;
BEGIN
  IF TG_OP = 'UPDATE' AND (NEW.id, NEW.trainer_id, NEW.path) IS DISTINCT FROM (OLD.id, OLD.trainer_id, OLD.path) THEN
    RAISE EXCEPTION 'A registered PDF identity is immutable';
  END IF;
  IF NEW.review_status <> 'approved' THEN
    NEW.approved_pdf_object_id := NULL;
    NEW.approved_pdf_object_version := NULL;
    NEW.approved_pdf_sha256 := NULL;
    RETURN NEW;
  END IF;
  SELECT * INTO scan FROM current_clean_program_pdf(NEW.id);
  IF NOT FOUND OR NEW.reviewed_by IS NULL OR NEW.reviewed_by = NEW.trainer_id
     OR NOT has_role(NEW.reviewed_by, 'admin') THEN
    RAISE EXCEPTION 'Current clean scan and independent PDF review required';
  END IF;
  NEW.approved_pdf_object_id := scan.object_id;
  NEW.approved_pdf_object_version := scan.object_version;
  NEW.approved_pdf_sha256 := scan.sha256;
  RETURN NEW;
END
$$;

CREATE TRIGGER program_pdf_review_scan_guard
BEFORE INSERT OR UPDATE OF id, trainer_id, path, review_status, reviewed_by, reviewed_at,
  approved_pdf_object_id, approved_pdf_object_version, approved_pdf_sha256
ON public.program_assets
FOR EACH ROW EXECUTE FUNCTION public.require_clean_program_pdf_review();

CREATE FUNCTION public.may_review_program_pdf(p_path text) RETURNS boolean
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public, pg_temp AS $$
  SELECT has_role(auth.uid(), 'admin') AND EXISTS (
    SELECT 1 FROM program_assets a
    JOIN LATERAL current_clean_program_pdf(a.id) s ON true
    WHERE a.path = p_path AND a.trainer_id <> auth.uid()
  )
$$;

DROP POLICY program_pdf_read ON storage.objects;
CREATE POLICY program_pdf_read ON storage.objects FOR SELECT TO authenticated USING (
  bucket_id = 'program-downloads'
  AND ((storage.foldername(name))[1] = auth.uid()::text OR public.may_review_program_pdf(name))
);
DROP POLICY program_pdf_private ON storage.objects;
CREATE POLICY program_pdf_private ON storage.objects AS RESTRICTIVE FOR SELECT TO anon, authenticated USING (
  bucket_id <> 'program-downloads'
  OR ((storage.foldername(name))[1] = auth.uid()::text OR public.may_review_program_pdf(name))
);

CREATE FUNCTION public.program_pdf_review_path(p_user uuid, p_asset uuid) RETURNS text
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public, pg_temp AS $$
  SELECT a.path FROM program_assets a WHERE a.id = p_asset AND (
    a.trainer_id = p_user OR (
      has_role(p_user, 'admin')
      AND EXISTS (SELECT 1 FROM current_clean_program_pdf(a.id))
    )
  )
$$;

CREATE OR REPLACE FUNCTION public.program_asset_access(p_user uuid, p_edition uuid, p_asset uuid)
RETURNS TABLE(path text, deadline timestamptz)
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_temp AS $$
BEGIN
  IF NOT creator_program_access(p_user, p_edition)
     OR NOT EXISTS (
       SELECT 1 FROM program_edition_assets x
       WHERE x.edition_id = p_edition AND x.asset_id = p_asset
     )
     OR NOT program_pdf_delivery_ready(p_asset) THEN
    RAISE EXCEPTION 'Purchased file access denied';
  END IF;
  PERFORM pg_advisory_xact_lock(hashtext('download:' || p_user));
  IF (SELECT count(*) FROM program_download_events
      WHERE user_id = p_user AND created_at > now() - interval '1 minute') >= 30 THEN
    RAISE EXCEPTION 'Download limit reached';
  END IF;
  INSERT INTO program_download_events(user_id, asset_id) VALUES (p_user, p_asset);
  RETURN QUERY SELECT a.path, creator_program_deadline(p_user, p_edition)
    FROM program_assets a WHERE a.id = p_asset;
END
$$;

CREATE FUNCTION public.require_ready_program_pdf_publication() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_temp AS $$
BEGIN
  IF NEW.published AND NOT program_edition_pdfs_ready(NEW.current_edition) THEN
    RAISE EXCEPTION 'Program contains a PDF without current scan and review evidence';
  END IF;
  RETURN NEW;
END
$$;
CREATE TRIGGER program_pdf_publication_scan_guard
BEFORE INSERT OR UPDATE OF published, current_edition ON public.trainer_programs
FOR EACH ROW EXECUTE FUNCTION public.require_ready_program_pdf_publication();

CREATE FUNCTION public.require_ready_program_pdf_order() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_temp AS $$
BEGIN
  IF NOT program_edition_pdfs_ready(NEW.edition_id) THEN
    RAISE EXCEPTION 'Program contains a PDF without current scan and review evidence';
  END IF;
  RETURN NEW;
END
$$;
CREATE TRIGGER program_pdf_order_scan_guard BEFORE INSERT ON public.program_orders
FOR EACH ROW EXECUTE FUNCTION public.require_ready_program_pdf_order();

-- Existing pending orders reuse the original edition and never insert a new
-- row. Recheck those PDF proofs before returning a Checkout order.
ALTER FUNCTION public.begin_program_order(uuid, uuid) RENAME TO begin_program_order_before_pdf_guard;
REVOKE ALL ON FUNCTION public.begin_program_order_before_pdf_guard(uuid, uuid)
FROM PUBLIC, anon, authenticated, service_role;
CREATE FUNCTION public.begin_program_order(p_user uuid, p_program uuid)
RETURNS SETOF public.program_orders
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_temp AS $$
DECLARE program_order program_orders%ROWTYPE;
BEGIN
  FOR program_order IN SELECT * FROM begin_program_order_before_pdf_guard(p_user, p_program)
  LOOP
    IF NOT program_edition_pdfs_ready(program_order.edition_id) THEN
      RAISE EXCEPTION 'Program contains a PDF without current scan and review evidence';
    END IF;
    RETURN NEXT program_order;
  END LOOP;
END
$$;
REVOKE ALL ON FUNCTION public.begin_program_order(uuid, uuid) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.begin_program_order(uuid, uuid) TO service_role;

CREATE OR REPLACE FUNCTION public.guard_new_program_payment() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_temp AS $$
BEGIN
  IF NEW.paid_at IS NOT NULL AND OLD.paid_at IS NULL
     AND (NOT creator_can_sell(NEW.trainer_id) OR NOT program_edition_pdfs_ready(NEW.edition_id)) THEN
    NEW.refund_pending := true;
    INSERT INTO program_refund_requests(order_id, reason)
    VALUES (NEW.id, 'Paid delivery is unfulfillable at settlement') ON CONFLICT DO NOTHING;
  END IF;
  RETURN NEW;
END
$$;

REVOKE ALL ON FUNCTION
  public.program_pdf_scan_source(uuid),
  public.record_program_pdf_scan(uuid, uuid, text, jsonb),
  public.current_clean_program_pdf(uuid),
  public.program_pdf_delivery_ready(uuid),
  public.program_edition_pdfs_ready(uuid),
  public.require_clean_program_pdf_review(),
  public.may_review_program_pdf(text),
  public.program_pdf_review_path(uuid, uuid),
  public.require_ready_program_pdf_publication(),
  public.require_ready_program_pdf_order()
FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.record_program_pdf_scan(uuid, uuid, text, jsonb),
  public.program_pdf_scan_source(uuid), public.program_pdf_review_path(uuid, uuid) TO service_role;
-- Both roles evaluate the storage policy, but only a signed-in admin can pass it.
GRANT EXECUTE ON FUNCTION public.may_review_program_pdf(text) TO anon, authenticated;

COMMIT;
