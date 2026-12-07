BEGIN;
-- No paid entitlement, enrollment or transaction is created. Existing
-- workouts retain their original access. The normal owner edit/review policy
-- continues to apply when a trainer changes the setting.
ALTER TABLE public.trainer_videos
  ADD COLUMN registration_required boolean NOT NULL DEFAULT false;
COMMIT;
