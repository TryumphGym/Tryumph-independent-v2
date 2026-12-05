BEGIN;

CREATE FUNCTION public.list_program_pdf_review_queue()
RETURNS TABLE (
  asset_id uuid, trainer_id uuid, title text, review_status text, scan_status text
)
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = public, pg_temp AS $$
BEGIN
  IF auth.uid() IS NULL OR NOT has_role(auth.uid(), 'admin') THEN
    RAISE EXCEPTION 'Program PDF reviewer role required';
  END IF;

  RETURN QUERY
  SELECT a.id, a.trainer_id, a.title, a.review_status,
    CASE
      WHEN a.trainer_id = auth.uid() THEN 'independent_reviewer'
      WHEN o.id IS NULL OR o.version IS NULL OR length(o.version) NOT BETWEEN 1 AND 200 THEN 'storage_unavailable'
      WHEN s.asset_id IS NULL THEN 'awaiting_scan'
      WHEN s.object_id <> o.id OR s.object_version <> o.version THEN 'rescan_required'
      WHEN s.decision = 'rejected' THEN 'scan_rejected'
      WHEN s.decision = 'error' THEN 'scan_failed'
      WHEN a.review_status = 'approved' AND a.approved_pdf_sha256 = s.sha256
        AND a.approved_pdf_object_id = s.object_id AND a.approved_pdf_object_version = s.object_version
        THEN 'approved_current'
      ELSE 'ready_for_review'
    END
  FROM program_assets a
  LEFT JOIN LATERAL (
    SELECT candidate.id, candidate.version
    FROM storage.objects candidate
    WHERE candidate.bucket_id = 'program-downloads' AND candidate.name = a.path
    LIMIT 1
  ) o ON true
  LEFT JOIN program_pdf_scans s ON s.asset_id = a.id
  ORDER BY a.created_at DESC, a.id
  LIMIT 100;
END
$$;

REVOKE ALL ON FUNCTION public.list_program_pdf_review_queue()
FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.list_program_pdf_review_queue() TO authenticated;

COMMIT;
