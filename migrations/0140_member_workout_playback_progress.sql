BEGIN;
CREATE TABLE public.member_workout_playback_progress (
  user_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  video_id uuid NOT NULL REFERENCES public.trainer_videos(id) ON DELETE CASCADE,
  position_seconds integer NOT NULL CHECK (position_seconds BETWEEN 0 AND 18000),
  completed boolean NOT NULL DEFAULT false,
  updated_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (user_id,video_id)
);
ALTER TABLE public.member_workout_playback_progress ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.member_workout_playback_progress FROM PUBLIC,anon,authenticated;
CREATE FUNCTION public.read_member_workout_playback(p_owner uuid,p_video uuid)
RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = '' AS $$
BEGIN
  IF auth.uid() IS DISTINCT FROM p_owner OR p_owner IS NULL
    OR NOT public.account_can_act(p_owner,false)
    OR NOT EXISTS(SELECT 1 FROM public.profiles WHERE id=p_owner AND role='member')
    OR NOT public.feedback_can_access(p_owner,p_video)
  THEN RAISE EXCEPTION 'Workout progress unavailable' USING ERRCODE='42501'; END IF;
  RETURN (SELECT jsonb_build_object('position',position_seconds,'completed',completed)
    FROM public.member_workout_playback_progress WHERE user_id=p_owner AND video_id=p_video);
END;
$$;
CREATE FUNCTION public.save_member_workout_playback(p_owner uuid,p_video uuid,p_position integer,p_completed boolean)
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE duration integer;
BEGIN
  IF auth.uid() IS DISTINCT FROM p_owner OR p_owner IS NULL
    OR NOT public.account_can_act(p_owner,false)
    OR NOT EXISTS(SELECT 1 FROM public.profiles WHERE id=p_owner AND role='member')
    OR NOT public.feedback_can_access(p_owner,p_video)
  THEN RAISE EXCEPTION 'Workout progress unavailable' USING ERRCODE='42501'; END IF;
  SELECT least(minutes*60,18000) INTO duration FROM public.trainer_videos WHERE id=p_video;
  IF duration IS NULL OR duration <= 0 OR p_position IS NULL OR p_position < 0
    OR p_position > duration OR p_completed IS NULL
  THEN RAISE EXCEPTION 'Invalid playback progress' USING ERRCODE='22023'; END IF;
  INSERT INTO public.member_workout_playback_progress(user_id,video_id,position_seconds,completed)
  VALUES(p_owner,p_video,p_position,p_completed)
  ON CONFLICT(user_id,video_id) DO UPDATE SET position_seconds=EXCLUDED.position_seconds,
    completed=EXCLUDED.completed,updated_at=now();
END;
$$;
CREATE FUNCTION public.clear_member_workout_playback(p_owner uuid,p_video uuid)
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
BEGIN
  IF auth.uid() IS DISTINCT FROM p_owner OR p_owner IS NULL THEN
    RAISE EXCEPTION 'Workout progress unavailable' USING ERRCODE='42501';
  END IF;
  DELETE FROM public.member_workout_playback_progress WHERE user_id=p_owner AND video_id=p_video;
END;
$$;
REVOKE ALL ON FUNCTION public.read_member_workout_playback(uuid,uuid),public.save_member_workout_playback(uuid,uuid,integer,boolean),public.clear_member_workout_playback(uuid,uuid) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.read_member_workout_playback(uuid,uuid),public.save_member_workout_playback(uuid,uuid,integer,boolean),public.clear_member_workout_playback(uuid,uuid) TO authenticated;
COMMIT;
