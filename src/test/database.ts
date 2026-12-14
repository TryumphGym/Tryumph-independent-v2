import { PGlite } from "@electric-sql/pglite";
import { readdir, readFile } from "node:fs/promises";

/** Real isolated PostgreSQL engine; only Supabase platform schemas are emulated.
 * This never connects to the hosted project or applies production SQL. */
export async function createPlatformDatabase({ strictAuthSignup = false } = {}) {
  const db = new PGlite();
  await db.exec(`
    CREATE ROLE anon NOLOGIN;
    CREATE ROLE authenticated NOLOGIN;
    CREATE ROLE service_role NOLOGIN BYPASSRLS;
    CREATE SCHEMA auth; CREATE SCHEMA storage; CREATE SCHEMA extensions;
    CREATE FUNCTION auth.uid() RETURNS uuid LANGUAGE sql STABLE AS
      $$ SELECT nullif(current_setting('request.jwt.claim.sub',true),'')::uuid $$;
    CREATE TABLE auth.users(
      id uuid PRIMARY KEY,email text,raw_user_meta_data jsonb DEFAULT '{}',
      raw_app_meta_data jsonb DEFAULT '{}',is_anonymous boolean NOT NULL DEFAULT false,email_confirmed_at timestamptz
    );
    CREATE TABLE storage.buckets(id text PRIMARY KEY,name text,public boolean DEFAULT false,
      file_size_limit bigint,allowed_mime_types text[]);
    CREATE TABLE storage.objects(id uuid DEFAULT gen_random_uuid(),bucket_id text,name text,version text DEFAULT gen_random_uuid()::text);
    ALTER TABLE storage.objects ENABLE ROW LEVEL SECURITY;
    CREATE FUNCTION storage.foldername(text) RETURNS text[] LANGUAGE sql IMMUTABLE AS
      $$ SELECT string_to_array($1,'/') $$;
    -- Cryptographic entropy is irrelevant to these DB fixtures; production uses pgcrypto.
    CREATE FUNCTION extensions.gen_random_bytes(integer) RETURNS bytea LANGUAGE sql AS
      $$ SELECT decode(repeat('ab',$1),'hex') $$;
    GRANT USAGE ON SCHEMA public,auth,storage TO anon,authenticated,service_role;
    GRANT ALL ON ALL TABLES IN SCHEMA storage TO authenticated,service_role;
    CREATE PUBLICATION supabase_realtime;
  `);
  if (!strictAuthSignup) {
    // General domain fixtures stand in for users who completed email signup.
    // Registration tests use the undecorated Auth table and exercise the real guard.
    await db.exec(`
      CREATE FUNCTION auth.fixture_adult_signup() RETURNS trigger LANGUAGE plpgsql AS $$
      BEGIN
        NEW.email := coalesce(NEW.email, NEW.id::text || '@fixture.invalid');
        NEW.raw_user_meta_data := coalesce(NEW.raw_user_meta_data,'{}'::jsonb) || '{"adult_confirmed":true}'::jsonb;
        NEW.raw_app_meta_data := coalesce(NEW.raw_app_meta_data,'{}'::jsonb) || '{"provider":"email"}'::jsonb;
        RETURN NEW;
      END
      $$;
      CREATE TRIGGER fixture_adult_signup BEFORE INSERT ON auth.users
        FOR EACH ROW EXECUTE FUNCTION auth.fixture_adult_signup();
    `);
  }
  return db;
}

export async function createTestDatabase(through?: string, options?: { strictAuthSignup?: boolean }) {
  const db = await createPlatformDatabase(options);
  const directory = new URL("../../migrations/", import.meta.url);
  for (const file of (await readdir(directory))
    .filter((f) => f.endsWith(".sql") && (!through || f <= through))
    .sort()) {
    try {
      await db.exec(await readFile(new URL(file, directory), "utf8"));
    } catch (error) {
      await db.close();
      throw new Error(`Migration ${file} failed`, { cause: error });
    }
  }
  return db;
}

export async function asUser(
  db: PGlite,
  id: string,
  sql: string,
  params?: unknown[],
) {
  await db.query("SELECT set_config('request.jwt.claim.sub',$1,false)", [id]);
  await db.exec("SET ROLE authenticated");
  try {
    return await db.query(sql, params);
  } finally {
    await db.exec("RESET ROLE");
  }
}

export async function attestProgramPdfFixture(
  db: PGlite,
  assetId: string,
  path: string,
) {
  await db.query(
    `SELECT record_program_pdf_scan($1,id,version,jsonb_build_object(
      'sha256', repeat('a',64), 'decision', 'clean', 'clamav_version', 'ClamAV test',
      'definition_version', '1', 'definition_built_at', now(), 'scanned_at', clock_timestamp(),
      'qpdf_version', 'qpdf test'))
     FROM storage.objects WHERE bucket_id='program-downloads' AND name=$2`,
    [assetId, path],
  );
}
