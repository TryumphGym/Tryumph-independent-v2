BEGIN;

CREATE TABLE public.member_biographies (
  user_id uuid PRIMARY KEY REFERENCES auth.users(id) ON DELETE CASCADE,
  biography text NOT NULL CHECK (char_length(biography) BETWEEN 1 AND 300),
  share_with_friends boolean NOT NULL DEFAULT false
);

ALTER TABLE public.member_biographies ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.member_biographies FROM PUBLIC, anon, authenticated;

CREATE FUNCTION public.save_member_biography(p_biography text, p_share_with_friends boolean)
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE
  actor uuid := auth.uid();
  body text := btrim(coalesce(p_biography, ''));
BEGIN
  IF NOT public.account_can_act(actor, false) OR actor IS NULL
    OR NOT EXISTS (SELECT 1 FROM public.profiles WHERE id = actor AND role = 'member')
  THEN
    RAISE EXCEPTION 'Member account required' USING ERRCODE = '42501';
  END IF;
  IF body = '' THEN
    DELETE FROM public.member_biographies WHERE user_id = actor;
  ELSE
    INSERT INTO public.member_biographies(user_id, biography, share_with_friends)
    VALUES (actor, body, coalesce(p_share_with_friends, false))
    ON CONFLICT (user_id) DO UPDATE SET
      biography = EXCLUDED.biography,
      share_with_friends = EXCLUDED.share_with_friends;
  END IF;
END;
$$;

CREATE FUNCTION public.read_member_biography(p_member uuid)
RETURNS jsonb LANGUAGE sql STABLE SECURITY DEFINER SET search_path = '' AS $$
  SELECT jsonb_build_object(
    'biography', bio.biography,
    'shareWithFriends', CASE WHEN auth.uid() = p_member THEN bio.share_with_friends END
  )
  FROM public.member_biographies bio
  WHERE bio.user_id = p_member
    AND auth.uid() IS NOT NULL
    AND public.account_can_act(auth.uid(), false)
    AND public.account_can_act(p_member, false)
    AND EXISTS (SELECT 1 FROM public.profiles WHERE id = p_member AND role = 'member')
    AND (
      auth.uid() = p_member OR (
        bio.share_with_friends
        AND EXISTS (SELECT 1 FROM public.friendships WHERE user_id = auth.uid() AND friend_id = p_member)
        AND EXISTS (SELECT 1 FROM public.friendships WHERE user_id = p_member AND friend_id = auth.uid())
        AND NOT EXISTS (
          SELECT 1 FROM public.message_controls
          WHERE blocked AND (
            (user_id = auth.uid() AND other_id = p_member)
            OR (user_id = p_member AND other_id = auth.uid())
          )
        )
      )
    );
$$;

REVOKE ALL ON FUNCTION public.save_member_biography(text, boolean), public.read_member_biography(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.save_member_biography(text, boolean), public.read_member_biography(uuid) TO authenticated;

COMMIT;
