BEGIN;

-- Retain prior session preferences and add an independent opt-out for discovery
-- notices. Transactional reminders and reservation updates are unchanged.
ALTER TABLE public.notification_preferences
  ADD COLUMN followed_trainer_updates boolean NOT NULL DEFAULT true;

CREATE OR REPLACE FUNCTION public.creator_schedule_notice()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
DECLARE recipient uuid;
BEGIN
  IF NEW.session_type<>'scheduled' OR NEW.status<>'scheduled' THEN RETURN NEW; END IF;
  FOR recipient IN
    SELECT p.id FROM public.profiles p
    LEFT JOIN public.notification_preferences n ON n.user_id=p.id
    WHERE p.id<>NEW.trainer_id AND coalesce(p.extra->'followed','[]') ? NEW.trainer_id::text
      AND coalesce(n.followed_trainer_updates,true)
      AND public.account_can_act(p.id,false)
      AND public.live_class_chat_visible(p.id,NEW.trainer_id)
  LOOP
    PERFORM public.notify_account(recipient,'scheduled:'||NEW.id,'session',
      CASE WHEN NEW.price_cents=0 THEN 'A trainer you follow scheduled a free community class.'
           ELSE 'A trainer you follow scheduled a live class. Subscription and drop-in terms apply.' END,
      '/live?classId='||NEW.id);
  END LOOP;
  RETURN NEW;
END;
$$;

CREATE OR REPLACE FUNCTION public.deliver_trybe_poll_notices(p_limit integer DEFAULT 200) RETURNS integer LANGUAGE plpgsql SECURITY DEFINER SET search_path=public,pg_temp AS $$
DECLARE j record;p posts%ROWTYPE;q trybe_polls%ROWTYPE;m record;scanned integer;total integer:=0;
BEGIN
 IF p_limit IS NULL OR p_limit NOT BETWEEN 1 AND 500 THEN RAISE EXCEPTION 'Invalid notification batch size'; END IF;
 FOR j IN SELECT * FROM trybe_poll_notice_jobs WHERE finished_at IS NULL ORDER BY created_at,poll_id LIMIT 5 FOR UPDATE SKIP LOCKED LOOP
  SELECT * INTO p FROM posts WHERE id=j.poll_id;SELECT * INTO q FROM trybe_polls WHERE post_id=j.poll_id;
  IF p.id IS NULL OR p.is_hidden OR q.closed_at IS NOT NULL OR (q.expires_at IS NOT NULL AND q.expires_at<=clock_timestamp()) THEN UPDATE trybe_poll_notice_jobs SET finished_at=now() WHERE poll_id=j.poll_id;CONTINUE; END IF;
  scanned=0;
  FOR m IN SELECT user_id FROM trybe_memberships WHERE trybe_id=p.trybe AND joined_at<=p.created_at AND (j.cursor_id IS NULL OR user_id>j.cursor_id) ORDER BY user_id LIMIT p_limit-total LOOP
   scanned=scanned+1;total=total+1;
   IF m.user_id<>p.author_id AND account_can_act(m.user_id,false)
     AND creator_can_read_post(m.user_id,p.id) AND live_class_chat_visible(m.user_id,p.author_id) AND EXISTS(SELECT 1 FROM notification_preferences WHERE user_id=m.user_id AND poll_updates) THEN
    PERFORM notify_account(m.user_id,'trybe-poll:'||p.id,'poll',p.author_name||' posted a new poll: '||q.question,'/trybes?poll='||p.id);
   END IF;
   UPDATE trybe_poll_notice_jobs SET cursor_id=m.user_id WHERE poll_id=j.poll_id;
  END LOOP;
  IF scanned=0 OR NOT EXISTS(SELECT 1 FROM trybe_memberships WHERE trybe_id=p.trybe AND joined_at<=p.created_at AND user_id>(SELECT cursor_id FROM trybe_poll_notice_jobs WHERE poll_id=j.poll_id)) THEN UPDATE trybe_poll_notice_jobs SET finished_at=now() WHERE poll_id=j.poll_id; END IF;
  IF total>=p_limit THEN EXIT; END IF;
 END LOOP;RETURN total;
END $$;
COMMIT;
