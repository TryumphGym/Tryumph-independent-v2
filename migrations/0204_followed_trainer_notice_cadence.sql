BEGIN;

-- Batch announcements from the same trainer and preserve class-specific
-- transactional notices. The existing inbox unique key arbitrates retries
-- and concurrent inserts without a separate delivery store.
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
    PERFORM public.notify_account(recipient,
      'followed-trainer:'||NEW.trainer_id||':'||(statement_timestamp() AT TIME ZONE 'UTC')::date,'session',
      CASE WHEN NEW.price_cents=0 THEN 'A trainer you follow scheduled a free community class.'
           ELSE 'A trainer you follow scheduled a live class. Subscription and drop-in terms apply.' END,
      '/live?classId='||NEW.id);
  END LOOP;
  RETURN NEW;
END;
$$;
COMMIT;
