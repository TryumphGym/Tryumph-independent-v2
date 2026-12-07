BEGIN;
-- Private milestones recognize recorded personal activity, never payments,
-- exercise intensity, weight, appearance or competitive rankings.
CREATE TABLE public.member_earned_tryumphs (
 user_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
 achievement text NOT NULL CHECK(achievement IN ('first_step','showing_up','first_goal','fresh_start','making_time')),
 earned_at timestamptz NOT NULL DEFAULT now(),
 PRIMARY KEY(user_id,achievement)
);
ALTER TABLE public.member_earned_tryumphs ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.member_earned_tryumphs FROM PUBLIC,anon,authenticated;

CREATE FUNCTION public.recognize_member_tryumph(p_member uuid,p_achievement text)
RETURNS void LANGUAGE sql SECURITY DEFINER SET search_path='' AS $award$
 INSERT INTO public.member_earned_tryumphs(user_id,achievement)
 SELECT p_member,p_achievement WHERE EXISTS(SELECT 1 FROM public.profiles p WHERE p.id=p_member AND p.role='member')
 ON CONFLICT(user_id,achievement) DO NOTHING
$award$;
REVOKE ALL ON FUNCTION public.recognize_member_tryumph(uuid,text) FROM PUBLIC,anon,authenticated;

CREATE FUNCTION public.recognize_tryumph_from_activity()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $award$
BEGIN
 IF NOT EXISTS(SELECT 1 FROM public.profiles p WHERE p.id=NEW.user_id AND p.role='member') THEN RETURN NEW; END IF;
 IF TG_TABLE_NAME='account_activity_days' THEN
   IF NOT EXISTS(SELECT 1 FROM public.member_earned_tryumphs a WHERE a.user_id=NEW.user_id AND a.achievement='showing_up')
    AND (SELECT count(DISTINCT d.day) FROM public.account_activity_days d WHERE d.user_id=NEW.user_id)>=7
   THEN PERFORM public.recognize_member_tryumph(NEW.user_id,'showing_up'); END IF;
   IF NOT EXISTS(SELECT 1 FROM public.member_earned_tryumphs a WHERE a.user_id=NEW.user_id AND a.achievement='fresh_start')
    AND (SELECT max(d.day) FROM public.account_activity_days d WHERE d.user_id=NEW.user_id AND d.day<NEW.day)<=NEW.day-7
   THEN PERFORM public.recognize_member_tryumph(NEW.user_id,'fresh_start'); END IF;
 ELSIF TG_TABLE_NAME='member_fitness_goals' THEN
   IF NEW.completed THEN PERFORM public.recognize_member_tryumph(NEW.user_id,'first_goal'); END IF;
 ELSIF TG_TABLE_NAME='member_workout_log' THEN
   IF coalesce(NEW.activity_on,(NEW.logged_at AT TIME ZONE 'UTC')::date)<=(now() AT TIME ZONE 'UTC')::date THEN
     PERFORM public.recognize_member_tryumph(NEW.user_id,'first_step');
     IF NOT EXISTS(SELECT 1 FROM public.member_earned_tryumphs a WHERE a.user_id=NEW.user_id AND a.achievement='making_time')
       AND (SELECT coalesce(sum(w.duration_minutes),0) FROM public.member_workout_log w WHERE w.user_id=NEW.user_id AND coalesce(w.activity_on,(w.logged_at AT TIME ZONE 'UTC')::date)<=(now() AT TIME ZONE 'UTC')::date)>=60
     THEN PERFORM public.recognize_member_tryumph(NEW.user_id,'making_time'); END IF;
   END IF;
 ELSIF TG_TABLE_NAME IN ('member_workout_playback_progress','program_progress') THEN
   IF NEW.completed THEN PERFORM public.recognize_member_tryumph(NEW.user_id,'first_step'); END IF;
 END IF;
 RETURN NEW;
END;
$award$;
REVOKE ALL ON FUNCTION public.recognize_tryumph_from_activity() FROM PUBLIC,anon,authenticated;
CREATE TRIGGER recognize_tryumph_login AFTER INSERT ON public.account_activity_days FOR EACH ROW EXECUTE FUNCTION public.recognize_tryumph_from_activity();
CREATE TRIGGER recognize_tryumph_goal AFTER INSERT OR UPDATE OF completed ON public.member_fitness_goals FOR EACH ROW EXECUTE FUNCTION public.recognize_tryumph_from_activity();
CREATE TRIGGER recognize_tryumph_manual AFTER INSERT OR UPDATE OF activity_on,duration_minutes ON public.member_workout_log FOR EACH ROW EXECUTE FUNCTION public.recognize_tryumph_from_activity();
CREATE TRIGGER recognize_tryumph_playback AFTER INSERT OR UPDATE OF completed ON public.member_workout_playback_progress FOR EACH ROW EXECUTE FUNCTION public.recognize_tryumph_from_activity();
CREATE TRIGGER recognize_tryumph_program AFTER INSERT OR UPDATE OF completed ON public.program_progress FOR EACH ROW EXECUTE FUNCTION public.recognize_tryumph_from_activity();

-- Backfill only facts still present at migration time; do not invent historical award dates.
WITH known AS (
 SELECT user_id,'showing_up' AS achievement FROM public.account_activity_days GROUP BY user_id HAVING count(DISTINCT day)>=7
 UNION SELECT user_id,'first_goal' FROM public.member_fitness_goals WHERE completed
 UNION SELECT user_id,'first_step' FROM public.member_workout_log WHERE coalesce(activity_on,(logged_at AT TIME ZONE 'UTC')::date)<=(now() AT TIME ZONE 'UTC')::date
 UNION SELECT user_id,'first_step' FROM public.member_workout_playback_progress WHERE completed
 UNION SELECT user_id,'first_step' FROM public.program_progress WHERE completed
 UNION SELECT user_id,'making_time' FROM public.member_workout_log WHERE coalesce(activity_on,(logged_at AT TIME ZONE 'UTC')::date)<=(now() AT TIME ZONE 'UTC')::date GROUP BY user_id HAVING coalesce(sum(duration_minutes),0)>=60
 UNION SELECT user_id,'fresh_start' FROM (SELECT user_id,day,lag(day) OVER(PARTITION BY user_id ORDER BY day) AS previous_day FROM (SELECT DISTINCT user_id,day FROM public.account_activity_days) d) gaps WHERE day-previous_day>=7
)
INSERT INTO public.member_earned_tryumphs(user_id,achievement)
SELECT k.user_id,k.achievement FROM known k JOIN public.profiles p ON p.id=k.user_id AND p.role='member' ON CONFLICT DO NOTHING;

CREATE FUNCTION public.my_earned_tryumphs(p_owner uuid)
RETURNS TABLE(achievement text,earned_at timestamptz) LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path='' AS $award$
BEGIN
 IF p_owner IS NULL OR p_owner IS DISTINCT FROM auth.uid() OR NOT EXISTS(SELECT 1 FROM public.profiles p WHERE p.id=p_owner AND p.role='member') OR NOT public.account_can_act(p_owner,false)
 THEN RAISE EXCEPTION 'Member account required' USING ERRCODE='42501'; END IF;
 RETURN QUERY SELECT a.achievement,a.earned_at FROM public.member_earned_tryumphs a WHERE a.user_id=p_owner ORDER BY a.earned_at,a.achievement;
END;
$award$;
REVOKE ALL ON FUNCTION public.my_earned_tryumphs(uuid) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.my_earned_tryumphs(uuid) TO authenticated;
-- Preserve the existing export version and fields; add a private award list.
ALTER FUNCTION public.export_my_fitness_extensions(uuid) RENAME TO export_my_fitness_extensions_before_tryumphs;
REVOKE ALL ON FUNCTION public.export_my_fitness_extensions_before_tryumphs(uuid) FROM PUBLIC,anon,authenticated;
CREATE FUNCTION public.export_my_fitness_extensions(p_account uuid)
RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path='' AS $award$
BEGIN
 RETURN public.export_my_fitness_extensions_before_tryumphs(p_account) || jsonb_build_object('earned_tryumphs',
 (SELECT coalesce(jsonb_agg(jsonb_build_object('achievement',a.achievement,'earned_at',a.earned_at) ORDER BY a.earned_at,a.achievement),'[]'::jsonb)
 FROM public.member_earned_tryumphs a WHERE a.user_id=p_account AND p_account=auth.uid()));
END;
$award$;
REVOKE ALL ON FUNCTION public.export_my_fitness_extensions(uuid) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.export_my_fitness_extensions(uuid) TO authenticated;
COMMIT;
