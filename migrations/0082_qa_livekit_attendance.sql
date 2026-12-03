BEGIN;

CREATE TABLE public.qa_livekit_attendance (
  room_name text NOT NULL CHECK (room_name = 'tryumph-qa-nrnivekaxbmkkpvyuwyp-attendance'),
  user_id uuid NOT NULL REFERENCES auth.users(id),
  verified_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (room_name, user_id)
);

ALTER TABLE public.qa_livekit_attendance ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.qa_livekit_attendance FROM PUBLIC, anon, authenticated;
GRANT SELECT, INSERT ON public.qa_livekit_attendance TO service_role;

COMMIT;
