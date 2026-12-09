BEGIN;
-- Scheduled publication is a deliberate release of an exact approved,
-- unpublished edition. It never modifies price, entitlement, or payment gates.
ALTER TABLE public.trainer_programs ADD COLUMN publication_revision bigint NOT NULL DEFAULT 0;
CREATE FUNCTION tryumph_internal.program_publication_revision()
RETURNS trigger LANGUAGE plpgsql SET search_path='' AS $$
BEGIN
 IF TG_OP='INSERT' THEN NEW.publication_revision:=0;
 ELSIF (NEW.published,NEW.blocked,NEW.current_edition,NEW.trainer_id)
       IS DISTINCT FROM (OLD.published,OLD.blocked,OLD.current_edition,OLD.trainer_id)
 THEN NEW.publication_revision:=OLD.publication_revision+1;
 ELSE NEW.publication_revision:=OLD.publication_revision;
 END IF;
 RETURN NEW;
END;
$$;
CREATE TRIGGER track_program_publication_revision BEFORE INSERT OR UPDATE ON public.trainer_programs
 FOR EACH ROW EXECUTE FUNCTION tryumph_internal.program_publication_revision();
REVOKE ALL ON FUNCTION tryumph_internal.program_publication_revision() FROM PUBLIC,anon,authenticated,service_role;
CREATE TABLE public.creator_program_release_jobs (
 program_id uuid PRIMARY KEY REFERENCES public.trainer_programs(id) ON DELETE CASCADE,
 trainer_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
 edition_id uuid NOT NULL REFERENCES public.program_editions(id) ON DELETE CASCADE,
 publication_revision bigint NOT NULL,
 scheduled_at timestamptz NOT NULL,
 state text NOT NULL DEFAULT 'scheduled' CHECK(state IN ('scheduled','published','cancelled','blocked','superseded')),
 updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX creator_program_release_due ON public.creator_program_release_jobs(scheduled_at) WHERE state='scheduled';
ALTER TABLE public.creator_program_release_jobs ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.creator_program_release_jobs FROM PUBLIC,anon,authenticated,service_role;

CREATE FUNCTION tryumph_internal.program_release_eligible(p_program uuid,p_edition uuid,p_owner uuid)
RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path='' AS $$
 SELECT EXISTS(SELECT 1 FROM public.trainer_programs p JOIN public.program_editions e ON e.id=p.current_edition AND e.program_id=p.id
 WHERE p.id=p_program AND p.trainer_id=p_owner AND e.id=p_edition AND p.builder_version=2 AND NOT p.published AND NOT p.blocked
 AND e.review_status='approved' AND public.account_can_act(p_owner,false) AND public.trainer_is_eligible(p_owner,false)
 AND public.program_edition_pdfs_ready(e.id)
 AND NOT EXISTS(SELECT 1 FROM public.program_edition_videos x JOIN public.trainer_videos v ON v.id=x.video_id WHERE x.edition_id=e.id AND v.review_status<>'approved')
 AND NOT EXISTS(SELECT 1 FROM public.program_edition_images x JOIN public.program_images i ON i.id=x.image_id WHERE x.edition_id=e.id AND i.review_status<>'approved'));
$$;
CREATE FUNCTION public.set_creator_program_release(p_owner uuid,p_program uuid,p_edition uuid,p_at timestamptz)
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
DECLARE p public.trainer_programs%ROWTYPE;
BEGIN
 IF p_owner IS NULL OR p_owner IS DISTINCT FROM auth.uid() OR NOT public.account_can_act(p_owner,false)
 OR NOT EXISTS(SELECT 1 FROM public.profiles WHERE id=p_owner AND role='trainer') OR p_program IS NULL
 THEN RAISE EXCEPTION 'Expected trainer account required' USING ERRCODE='42501'; END IF;
 PERFORM pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtext('program-release:'||p_program::text));
 SELECT * INTO p FROM public.trainer_programs WHERE id=p_program AND trainer_id=p_owner FOR UPDATE;
 IF p.id IS NULL THEN RAISE EXCEPTION 'Own program required' USING ERRCODE='42501'; END IF;
 IF p_at IS NULL THEN
  UPDATE public.creator_program_release_jobs SET state='cancelled',updated_at=now() WHERE program_id=p_program AND trainer_id=p_owner AND state='scheduled';
  IF FOUND THEN INSERT INTO public.program_audit(actor,program_id,action) VALUES(p_owner,p_program,'scheduled_release_cancelled'); END IF;
  RETURN;
 END IF;
 IF NOT isfinite(p_at) OR p_at<now()+interval '5 minutes' OR p_at>now()+interval '90 days'
 OR p_edition IS NULL OR p_edition IS DISTINCT FROM p.current_edition
 OR NOT tryumph_internal.program_release_eligible(p_program,p_edition,p_owner)
 THEN RAISE EXCEPTION 'Choose an eligible unpublished approved edition and a release 5 minutes to 90 days in the future'; END IF;
 INSERT INTO public.creator_program_release_jobs(program_id,trainer_id,edition_id,publication_revision,scheduled_at,state)
 VALUES(p_program,p_owner,p_edition,p.publication_revision,p_at,'scheduled')
 ON CONFLICT(program_id) DO UPDATE SET trainer_id=excluded.trainer_id,edition_id=excluded.edition_id,
 publication_revision=excluded.publication_revision,scheduled_at=excluded.scheduled_at,state='scheduled',updated_at=now();
 INSERT INTO public.program_audit(actor,program_id,action,detail) VALUES(p_owner,p_program,'scheduled_release_saved',p_at::text);
END;
$$;
CREATE FUNCTION public.my_creator_program_release(p_owner uuid,p_program uuid)
RETURNS TABLE(edition_id uuid,scheduled_at timestamptz,state text)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path='' AS $$
 SELECT j.edition_id,j.scheduled_at,CASE WHEN j.state='scheduled' AND j.publication_revision<>p.publication_revision THEN 'superseded' ELSE j.state END
 FROM public.creator_program_release_jobs j JOIN public.trainer_programs p ON p.id=j.program_id AND p.trainer_id=j.trainer_id
 WHERE p_owner=auth.uid() AND public.account_can_act(p_owner,false) AND j.trainer_id=p_owner AND j.program_id=p_program;
$$;
CREATE FUNCTION public.publish_next_creator_program_release()
RETURNS boolean LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
DECLARE candidate uuid; job public.creator_program_release_jobs%ROWTYPE; p public.trainer_programs%ROWTYPE; outcome text;
BEGIN
 SELECT program_id INTO candidate FROM public.creator_program_release_jobs WHERE state='scheduled' AND scheduled_at<=now() ORDER BY scheduled_at,program_id LIMIT 1;
 IF candidate IS NULL THEN RETURN false; END IF;
 IF NOT pg_catalog.pg_try_advisory_xact_lock(pg_catalog.hashtext('program-release:'||candidate::text)) THEN RETURN false; END IF;
 SELECT * INTO job FROM public.creator_program_release_jobs WHERE program_id=candidate AND state='scheduled' AND scheduled_at<=now() FOR UPDATE;
 IF NOT FOUND THEN RETURN false; END IF;
 SELECT * INTO p FROM public.trainer_programs WHERE id=candidate FOR UPDATE;
 IF p.id IS NULL OR p.trainer_id IS DISTINCT FROM job.trainer_id OR p.current_edition IS DISTINCT FROM job.edition_id
 OR p.publication_revision<>job.publication_revision THEN outcome:='superseded';
 ELSIF NOT tryumph_internal.program_release_eligible(candidate,job.edition_id,job.trainer_id) THEN outcome:='blocked';
 ELSE
  UPDATE public.trainer_programs SET published=true WHERE id=candidate;
  outcome:='published';
 END IF;
 UPDATE public.creator_program_release_jobs SET state=outcome,updated_at=now() WHERE program_id=candidate;
 INSERT INTO public.program_audit(actor,program_id,action,detail) VALUES(job.trainer_id,candidate,'scheduled_release_'||outcome,'Exact reviewed edition scheduled by owner');
 RETURN true;
END;
$$;
REVOKE ALL ON FUNCTION tryumph_internal.program_release_eligible(uuid,uuid,uuid),
 public.set_creator_program_release(uuid,uuid,uuid,timestamptz),public.my_creator_program_release(uuid,uuid),
 public.publish_next_creator_program_release() FROM PUBLIC,anon,authenticated,service_role;
GRANT EXECUTE ON FUNCTION public.set_creator_program_release(uuid,uuid,uuid,timestamptz),public.my_creator_program_release(uuid,uuid) TO authenticated;
GRANT EXECUTE ON FUNCTION public.publish_next_creator_program_release() TO service_role;

CREATE OR REPLACE FUNCTION public.my_creator_content_schedule(p_owner uuid,p_from timestamptz,p_until timestamptz)
RETURNS TABLE(kind text,item_id uuid,title text,scheduled_for timestamptz,state text)
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path='' AS $$
BEGIN
 IF p_owner IS NULL OR auth.uid() IS DISTINCT FROM p_owner OR NOT public.account_can_act(p_owner,false)
 OR NOT EXISTS(SELECT 1 FROM public.profiles WHERE id=p_owner AND role='trainer')
 THEN RAISE EXCEPTION 'Trainer account required' USING ERRCODE='42501'; END IF;
 IF p_from IS NULL OR p_until IS NULL OR NOT isfinite(p_from) OR NOT isfinite(p_until)
 OR p_from>=p_until OR p_until-p_from>interval '93 days' THEN RAISE EXCEPTION 'Select a bounded schedule window'; END IF;
 RETURN QUERY SELECT * FROM (
  SELECT 'live'::text AS kind,l.id,l.title,l.starts_at,l.status AS state FROM public.live_sessions l WHERE l.trainer_id=p_owner AND l.status IN ('scheduled','live','cancelled')
  UNION ALL SELECT 'workout_release',v.id,v.title,a.public_at,v.review_status FROM public.creator_video_access a JOIN public.trainer_videos v ON v.id=a.video_id AND v.user_id=a.trainer_id WHERE a.trainer_id=p_owner AND a.audience='early' AND a.public_at IS NOT NULL
  UNION ALL SELECT 'trybe_post',c.id,left(c.body,120),c.scheduled_at,'scheduled' FROM public.creator_trybe_publications c WHERE c.author_id=p_owner AND c.published_at IS NULL AND c.scheduled_at IS NOT NULL
  UNION ALL SELECT 'program_release',p.id,p.title,j.scheduled_at,CASE WHEN j.state='scheduled' AND j.publication_revision<>p.publication_revision THEN 'superseded' ELSE j.state END
  FROM public.creator_program_release_jobs j JOIN public.trainer_programs p ON p.id=j.program_id AND p.trainer_id=j.trainer_id WHERE j.trainer_id=p_owner
 ) entries WHERE entries.starts_at>=p_from AND entries.starts_at<p_until ORDER BY entries.starts_at,entries.kind,entries.id LIMIT 501;
END;
$$;
COMMIT;
