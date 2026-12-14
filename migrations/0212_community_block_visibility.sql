BEGIN;

-- Resolve both directions even when a viewer's RLS hides the other person's
-- message-control row. The viewer is always the authenticated caller.
CREATE FUNCTION tryumph_internal.community_actor_visible(p_author uuid)
RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path='' AS $$
  SELECT public.has_role(auth.uid(),'admin') OR public.live_class_chat_visible(auth.uid(),p_author)
$$;
REVOKE ALL ON FUNCTION tryumph_internal.community_actor_visible(uuid) FROM PUBLIC,anon,authenticated,service_role;
GRANT EXECUTE ON FUNCTION tryumph_internal.community_actor_visible(uuid) TO anon,authenticated;

CREATE POLICY posts_community_block_guard ON public.posts
  AS RESTRICTIVE FOR SELECT TO anon,authenticated
  USING (tryumph_internal.community_actor_visible(author_id));

CREATE POLICY comments_community_block_read ON public.post_comments
  AS RESTRICTIVE FOR SELECT TO anon,authenticated
  USING (tryumph_internal.community_actor_visible(author_id)
    AND EXISTS (SELECT 1 FROM public.posts p WHERE p.id=post_id));
CREATE POLICY comments_community_block_write ON public.post_comments
  AS RESTRICTIVE FOR INSERT TO authenticated
  WITH CHECK (EXISTS (SELECT 1 FROM public.posts p WHERE p.id=post_id));

CREATE POLICY likes_community_block_read ON public.post_likes
  AS RESTRICTIVE FOR SELECT TO anon,authenticated
  USING (tryumph_internal.community_actor_visible(user_id)
    AND EXISTS (SELECT 1 FROM public.posts p WHERE p.id=post_id));
CREATE POLICY likes_community_block_write ON public.post_likes
  AS RESTRICTIVE FOR INSERT TO authenticated
  WITH CHECK (EXISTS (SELECT 1 FROM public.posts p WHERE p.id=post_id));

-- Protected polls and photo grants bypass table RLS through this helper.
CREATE OR REPLACE FUNCTION public.creator_can_read_post(p_user uuid,p_post uuid)
RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path='' AS $$
  SELECT EXISTS(SELECT 1 FROM public.posts p WHERE p.id=p_post AND (
    p.author_id=p_user OR public.has_role(p_user,'admin')
    OR (NOT p.is_hidden AND public.post_photos_ready(p.id)
      AND public.live_class_chat_visible(p_user,p.author_id)
      AND CASE WHEN p.audience='subscribers'
        THEN public.creator_membership_benefit(p_user,p.author_id,'trybePosts')
        ELSE p.visibility='public' OR EXISTS(
          SELECT 1 FROM public.trybe_memberships m WHERE m.user_id=p_user AND m.trybe_id=p.trybe)
      END)
  ));
$$;
COMMIT;
