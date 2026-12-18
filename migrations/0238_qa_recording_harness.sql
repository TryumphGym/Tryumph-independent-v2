BEGIN;

CREATE TABLE public.qa_recording_fixtures (
 id uuid PRIMARY KEY,
 trainer uuid NOT NULL REFERENCES auth.users(id),
 observer uuid NOT NULL REFERENCES auth.users(id),
 opens_at timestamptz NOT NULL,
 closes_at timestamptz NOT NULL,
 endpoint text NOT NULL CHECK (endpoint ~ '^https://[a-f0-9]{32}[.]r2[.]cloudflarestorage[.]com$'),
 bucket text NOT NULL CHECK (bucket ~ '^tryumph-qa-recordings(-[a-z0-9-]+)?$'),
 library text NOT NULL CHECK (library ~ '^[1-9][0-9]+$' AND library<>'789649'),
 capture text NOT NULL DEFAULT 'idle' CHECK (capture IN ('idle','starting','processing','completed','failed')),
 egress_id text UNIQUE,
 object_bytes bigint CHECK (object_bytes>0),
 import_state text NOT NULL DEFAULT 'pending' CHECK (import_state IN ('pending','allocating','uploading','imported')),
 bunny_guid uuid UNIQUE,
 room_closed boolean NOT NULL DEFAULT false,
 cleanup_started boolean NOT NULL DEFAULT false,
 cleaned boolean NOT NULL DEFAULT false,
 CHECK (trainer<>observer AND isfinite(opens_at) AND isfinite(closes_at) AND
        closes_at>opens_at AND closes_at<=opens_at+interval '15 minutes'),
 CHECK ((capture IN ('idle','starting'))=(egress_id IS NULL)),
 CHECK ((capture='completed')=(object_bytes IS NOT NULL)),
 CHECK ((import_state IN ('uploading','imported'))=(bunny_guid IS NOT NULL)),
 CHECK (NOT cleanup_started OR room_closed),
 CHECK (NOT cleaned OR cleanup_started)
);
ALTER TABLE public.qa_recording_fixtures ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.qa_recording_fixtures FROM PUBLIC,anon,authenticated,service_role;
GRANT SELECT,UPDATE (capture,egress_id,object_bytes,import_state,bunny_guid,room_closed,cleanup_started,cleaned)
 ON public.qa_recording_fixtures TO service_role;
COMMIT;
