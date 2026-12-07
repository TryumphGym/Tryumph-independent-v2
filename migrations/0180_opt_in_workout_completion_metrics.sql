BEGIN;
-- Explicitly opted-in self-reported workout completion, not exercise verification.
-- Keep consent in a separate row so existing private completion marks stay private.
CREATE TABLE public.workout_completion_metric_consent (
 user_id uuid NOT NULL,
 video_id uuid NOT NULL,
 opted_in_at timestamptz NOT NULL DEFAULT now(),
 PRIMARY KEY(user_id,video_id),
 FOREIGN KEY(user_id,video_id) REFERENCES public.member_workout_playback_progress(user_id,video_id) ON DELETE CASCADE
);
ALTER TABLE public.workout_completion_metric_consent ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.workout_completion_metric_consent FROM PUBLIC,anon,authenticated;
GRANT ALL ON public.workout_completion_metric_consent TO service_role;
CREATE FUNCTION public.set_workout_completion_metric_consent(p_owner uuid,p_video uuid,p_share boolean)
RETURNS boolean LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
BEGIN
 IF p_owner IS NULL OR p_owner IS DISTINCT FROM auth.uid() OR p_share IS NULL THEN RAISE EXCEPTION 'Expected member account required' USING ERRCODE='42501'; END IF;
 IF NOT p_share THEN DELETE FROM public.workout_completion_metric_consent WHERE user_id=p_owner AND video_id=p_video; RETURN false; END IF;
 IF NOT public.account_can_act(p_owner,false) OR NOT EXISTS(SELECT 1 FROM public.profiles WHERE id=p_owner AND role='member') OR public.has_role(p_owner,'admin') OR NOT public.feedback_can_access(p_owner,p_video) THEN RAISE EXCEPTION 'Workout sharing unavailable'; END IF;
 PERFORM 1 FROM public.member_workout_playback_progress WHERE user_id=p_owner AND video_id=p_video AND completed FOR UPDATE;
 IF NOT FOUND THEN RAISE EXCEPTION 'Mark the workout complete first'; END IF;
 IF NOT EXISTS(SELECT 1 FROM public.trainer_videos WHERE id=p_video AND review_status='approved' AND access_scope='public' AND user_id<>p_owner) THEN RAISE EXCEPTION 'Workout sharing unavailable'; END IF;
 INSERT INTO public.workout_completion_metric_consent(user_id,video_id) VALUES(p_owner,p_video) ON CONFLICT DO NOTHING;
 RETURN true;
END $$;
CREATE FUNCTION public.my_workout_completion_metric_consent(p_owner uuid,p_video uuid)
RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path='' AS $$
 SELECT p_owner=auth.uid() AND EXISTS(SELECT 1 FROM public.workout_completion_metric_consent WHERE user_id=p_owner AND video_id=p_video);
$$;
CREATE FUNCTION public.clear_uncompleted_workout_metric_consent()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
BEGIN
 IF NOT NEW.completed THEN DELETE FROM public.workout_completion_metric_consent WHERE user_id=NEW.user_id AND video_id=NEW.video_id; END IF;
 RETURN NEW;
END $$;
CREATE TRIGGER clear_uncompleted_workout_metric_consent AFTER UPDATE OF completed ON public.member_workout_playback_progress
FOR EACH ROW EXECUTE FUNCTION public.clear_uncompleted_workout_metric_consent();
CREATE FUNCTION public.creator_workout_completion_metric(p_owner uuid,p_start timestamptz,p_end timestamptz)
RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path='' AS $$
BEGIN
 IF p_owner IS NULL OR p_owner IS DISTINCT FROM auth.uid() OR NOT public.trainer_is_eligible(p_owner,false)
 OR p_start IS NULL OR p_end IS NULL OR NOT isfinite(p_start) OR NOT isfinite(p_end) OR p_start>=p_end OR p_end-p_start>interval '366 days'
 THEN RAISE EXCEPTION 'Trainer and valid period required' USING ERRCODE='42501'; END IF;
 RETURN (SELECT jsonb_build_object('completions',CASE WHEN count(DISTINCT c.user_id)>=10 THEN count(*)/10*10 END)
 FROM public.workout_completion_metric_consent c
 JOIN public.member_workout_playback_progress p ON p.user_id=c.user_id AND p.video_id=c.video_id AND p.completed
 JOIN public.trainer_videos v ON v.id=c.video_id AND v.user_id=p_owner AND v.access_scope='public' AND v.review_status='approved'
 WHERE c.opted_in_at>=p_start AND c.opted_in_at<p_end AND public.account_can_act(c.user_id,false));
END $$;
REVOKE ALL ON FUNCTION public.set_workout_completion_metric_consent(uuid,uuid,boolean),public.my_workout_completion_metric_consent(uuid,uuid),public.creator_workout_completion_metric(uuid,timestamptz,timestamptz),public.clear_uncompleted_workout_metric_consent() FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.set_workout_completion_metric_consent(uuid,uuid,boolean),public.my_workout_completion_metric_consent(uuid,uuid),public.creator_workout_completion_metric(uuid,timestamptz,timestamptz) TO authenticated;
COMMIT;
