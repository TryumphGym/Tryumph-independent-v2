BEGIN;

-- Completion rows identify a guide by UUID. Keep one entry per guide while
-- preserving the trainer's original display order and all edition links.
CREATE FUNCTION public.canonical_program_downloads(p_ids jsonb)
RETURNS jsonb
LANGUAGE sql IMMUTABLE STRICT
SET search_path = pg_catalog
AS $$
  SELECT CASE WHEN jsonb_typeof(p_ids) = 'array' THEN (
    SELECT coalesce(jsonb_agg(id ORDER BY first_position), '[]'::jsonb)
    FROM (
      SELECT lower(value) AS id, min(position) AS first_position
      FROM jsonb_array_elements_text(p_ids) WITH ORDINALITY AS guides(value, position)
      GROUP BY lower(value)
    ) AS unique_guides
  ) ELSE p_ids END
$$;

UPDATE public.program_drafts
SET document = jsonb_set(document, '{downloads}', public.canonical_program_downloads(document->'downloads'))
WHERE document->'downloads' IS DISTINCT FROM public.canonical_program_downloads(document->'downloads');

UPDATE public.program_editions
SET document = jsonb_set(document, '{downloads}', public.canonical_program_downloads(document->'downloads'))
WHERE document->'downloads' IS DISTINCT FROM public.canonical_program_downloads(document->'downloads');

ALTER TABLE public.program_drafts ADD CONSTRAINT program_draft_unique_downloads
  CHECK (document->'downloads' = public.canonical_program_downloads(document->'downloads'));
ALTER TABLE public.program_editions ADD CONSTRAINT program_edition_unique_downloads
  CHECK (document->'downloads' = public.canonical_program_downloads(document->'downloads'));

REVOKE ALL ON FUNCTION public.canonical_program_downloads(jsonb) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.canonical_program_downloads(jsonb) TO service_role;

COMMIT;
