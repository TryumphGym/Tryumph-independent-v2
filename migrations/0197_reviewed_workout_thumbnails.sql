BEGIN;
CREATE TABLE public.workout_thumbnails (
  video_id uuid PRIMARY KEY REFERENCES public.trainer_videos(id) ON DELETE CASCADE,
  image_id uuid NOT NULL REFERENCES public.program_images(id)
);
ALTER TABLE public.workout_thumbnails ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.workout_thumbnails FROM PUBLIC, anon, authenticated, service_role;
GRANT SELECT ON public.workout_thumbnails TO authenticated;
CREATE POLICY workout_thumbnail_owner ON public.workout_thumbnails FOR SELECT TO authenticated
USING (EXISTS (SELECT 1 FROM public.trainer_videos v WHERE v.id=video_id AND v.user_id=auth.uid()));

CREATE FUNCTION public.set_workout_thumbnail(p_owner uuid,p_video uuid,p_image uuid)
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
BEGIN
  IF auth.uid() IS NULL OR p_owner IS DISTINCT FROM auth.uid()
    OR NOT EXISTS (SELECT 1 FROM public.trainer_videos v WHERE v.id=p_video AND v.user_id=p_owner)
    OR NOT public.account_can_act(p_owner,false)
  THEN RAISE EXCEPTION 'Workout owner required' USING ERRCODE='42501'; END IF;
  IF p_image IS NULL THEN
    DELETE FROM public.workout_thumbnails WHERE video_id=p_video;
    RETURN;
  END IF;
  IF NOT public.trainer_is_eligible(p_owner,false) OR NOT EXISTS (
    SELECT 1 FROM public.program_images i WHERE i.id=p_image AND i.trainer_id=p_owner
      AND i.review_status='approved' AND i.reviewed_by IS NOT NULL AND i.reviewed_by<>p_owner
  ) THEN RAISE EXCEPTION 'Independently approved image required' USING ERRCODE='42501'; END IF;
  INSERT INTO public.workout_thumbnails(video_id,image_id) VALUES(p_video,p_image)
  ON CONFLICT(video_id) DO UPDATE SET image_id=excluded.image_id;
END;
$$;

CREATE FUNCTION public.public_workout_thumbnail_path(p_video uuid)
RETURNS text LANGUAGE sql STABLE SECURITY DEFINER SET search_path='' AS $$
 SELECT i.object_path
 FROM public.workout_thumbnails t JOIN public.public_workout_catalog v ON v.id=t.video_id
 JOIN public.program_images i ON i.id=t.image_id AND i.trainer_id=v.user_id
 WHERE t.video_id=p_video AND i.review_status='approved' AND i.reviewed_by IS NOT NULL
   AND i.reviewed_by<>v.user_id AND public.trainer_is_eligible(v.user_id,false)
$$;
REVOKE ALL ON FUNCTION public.set_workout_thumbnail(uuid,uuid,uuid),public.public_workout_thumbnail_path(uuid)
  FROM PUBLIC,anon,authenticated,service_role;
GRANT EXECUTE ON FUNCTION public.set_workout_thumbnail(uuid,uuid,uuid) TO authenticated;
GRANT EXECUTE ON FUNCTION public.public_workout_thumbnail_path(uuid) TO service_role;
COMMIT;
