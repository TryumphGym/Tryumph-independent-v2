BEGIN;

CREATE FUNCTION tryumph_internal.guard_trybe_post_interaction()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE
  actor uuid;
  author uuid;
BEGIN
  IF TG_TABLE_NAME = 'post_comments' THEN
    actor := NEW.author_id;
  ELSE
    actor := NEW.user_id;
  END IF;
  SELECT author_id INTO author FROM public.posts WHERE id = NEW.post_id;
  IF EXISTS (
    SELECT 1 FROM public.message_controls
    WHERE blocked AND ((user_id = actor AND other_id = author)
                    OR (user_id = author AND other_id = actor))
  ) THEN
    RAISE EXCEPTION 'new row violates row-level security policy for table "%"', TG_TABLE_NAME
      USING ERRCODE = '42501';
  END IF;
  RETURN NEW;
END;
$$;

CREATE TRIGGER guard_blocked_trybe_comment
  BEFORE INSERT ON public.post_comments
  FOR EACH ROW EXECUTE FUNCTION tryumph_internal.guard_trybe_post_interaction();
CREATE TRIGGER guard_blocked_trybe_reaction
  BEFORE INSERT ON public.post_likes
  FOR EACH ROW EXECUTE FUNCTION tryumph_internal.guard_trybe_post_interaction();

CREATE OR REPLACE FUNCTION public.reply_creator_comment(p_id uuid, p_text text)
RETURNS uuid LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE
  post uuid;
  owner uuid;
  commenter uuid;
  result uuid;
BEGIN
  SELECT p.id, p.author_id, c.author_id INTO post, owner, commenter
  FROM public.post_comments c JOIN public.posts p ON p.id = c.post_id WHERE c.id = p_id;
  IF owner IS DISTINCT FROM auth.uid() OR NOT public.account_can_act(auth.uid(), true)
    OR NOT public.can_see_trybe((SELECT trybe FROM public.posts WHERE id = post))
    OR NOT EXISTS (SELECT 1 FROM public.profiles WHERE id = auth.uid() AND role = 'trainer')
  THEN RAISE EXCEPTION 'Authorized trainer post owner required'; END IF;
  IF EXISTS (
    SELECT 1 FROM public.message_controls
    WHERE blocked AND ((user_id = owner AND other_id = commenter)
                    OR (user_id = commenter AND other_id = owner))
  ) THEN
    RAISE EXCEPTION 'This post interaction is unavailable' USING ERRCODE = '42501';
  END IF;
  PERFORM pg_advisory_xact_lock(hashtext('comment-reply:' || auth.uid()));
  IF (SELECT count(*) FROM public.post_comments
      WHERE author_id = auth.uid() AND created_at > now() - interval '1 minute') >= 20
  THEN RAISE EXCEPTION 'Please wait before replying again'; END IF;
  INSERT INTO public.post_comments(post_id, author_id, author_name, text)
  SELECT post, auth.uid(), name, trim(p_text) FROM public.profiles WHERE id = auth.uid()
  RETURNING id INTO result;
  RETURN result;
END;
$$;

REVOKE ALL ON FUNCTION tryumph_internal.guard_trybe_post_interaction()
  FROM PUBLIC, anon, authenticated, service_role;

COMMIT;
