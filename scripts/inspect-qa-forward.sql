-- Run only in the existing Tryumph-QA project. Return counts and booleans.
WITH public_counts AS (
  SELECT table_name,
    ((xpath('//*[local-name()="n"]/text()',
      query_to_xml(format('SELECT count(*) AS n FROM %I.%I', table_schema, table_name),
        false, false, '')))[1]::text)::bigint AS row_count
  FROM information_schema.tables
  WHERE table_schema = 'public' AND table_type = 'BASE TABLE'
),
ledger AS (
  SELECT count(*) AS entries,
    encode(extensions.digest(string_agg(version || ':' || coalesce(name, ''), E'\n' ORDER BY version), 'sha256'), 'hex') AS fingerprint,
    bool_or(name LIKE '%0126_trainer_profile_visits') AS has_baseline,
    bool_or(name LIKE '%0128_creator_membership_metrics' OR name LIKE '%0238_qa_recording_harness') AS has_proposal_boundary
  FROM supabase_migrations.schema_migrations
),
accounts AS (
  SELECT count(*) AS total,
    count(*) FILTER (WHERE lower(email) ~ '(@[^@]*[.](test|invalid|example|localhost)$|@example[.](com|net|org)$)') AS reserved_domains,
    count(*) FILTER (WHERE lower(email) ~ '^[^@]+[+]qa@tryumphgym[.]com$') AS founder_qa_aliases
  FROM auth.users
)
SELECT
  (SELECT row_to_json(ledger) FROM ledger) AS migration_ledger,
  (SELECT row_to_json(accounts) FROM accounts) AS accounts,
  (SELECT count(*) FROM storage.objects) AS storage_objects,
  (SELECT count(*) FROM public.program_assets) AS registered_program_assets,
  (SELECT count(*) FROM storage.objects o JOIN storage.buckets b ON b.id = o.bucket_id
    WHERE b.id = 'program-downloads' AND NOT b.public) AS private_program_objects,
  (SELECT count(*) FROM public.school_tutorials
    WHERE published OR instructions <> '' OR screenshots <> '[]'::jsonb OR video_id IS NOT NULL) AS customized_tutorials,
  (SELECT count(*) FROM public.stripe_event_processing WHERE completed_at IS NULL OR lease_until > now()) AS stripe_events_unfinished,
  (SELECT coalesce(bool_or(enabled), false) FROM public.creator_commerce) AS memberships_enabled,
  (SELECT coalesce(bool_or(enabled), false) FROM public.program_commerce) AS program_commerce_enabled,
  has_function_privilege('service_role','public.program_pdf_review_path(uuid,uuid)','EXECUTE')
    AND NOT has_function_privilege('authenticated','public.program_pdf_review_path(uuid,uuid)','EXECUTE')
    AND NOT has_function_privilege('anon','public.program_pdf_review_path(uuid,uuid)','EXECUTE') AS pdf_reviewer_service_only,
  (SELECT count(*) FROM public_counts) AS public_table_count,
  (SELECT count(row_count) FROM public_counts) AS public_tables_counted,
  (SELECT jsonb_object_agg(table_name,row_count ORDER BY table_name) FROM public_counts WHERE row_count > 0) AS nonempty_public_tables;
