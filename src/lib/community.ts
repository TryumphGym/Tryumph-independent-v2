import { useEffect, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { registeredUserId } from "./registered-identity";

export function useUserId() {
  const [id, setId] = useState<string | null>(null);
  useEffect(() => {
    let active = true;
    let sawAuthChange = false;
    const { data } = supabase.auth.onAuthStateChange((_e, sess) => {
      sawAuthChange = true;
      if (active) setId(registeredUserId(sess?.user));
    });
    void supabase.auth.getSession().then(({ data }) => {
      if (active && !sawAuthChange) setId(registeredUserId(data.session?.user));
    }).catch(() => {
      if (active && !sawAuthChange) setId(null);
    });
    return () => {
      active = false;
      data.subscription.unsubscribe();
    };
  }, []);
  return id;
}

export type CPost = {
  id: string;
  creator_publication_id?: string | null;
  shared_content_kind?: string | null;
  shared_content_id?: string | null;
  visibility: string;
  audience?: string;
  official?: boolean;
  is_hidden?: boolean;
  is_pinned?: boolean;
  author_id: string | null;
  author_name: string;
  trybe: string;
  kind: string;
  text: string;
  created_at: string;
  likes: number;
  liked: boolean;
  comments: {
    id: string;
    author_id: string;
    author_name: string;
    text: string;
  }[];
};
export type Friend = {
  friend_id: string;
  friend_name: string;
  partner: boolean;
};
export type FriendRequest = {
  requester_id: string;
  recipient_id: string;
  requester_name: string;
  recipient_name: string;
};
export function useFriendRequests(me: string | null) {
  const query = useQuery({
    queryKey: ["friend-requests", me],
    enabled: !!me,
    gcTime: 0,
    retry: false,
    refetchInterval: 5000,
    queryFn: async ({ signal }) => {
      if (!me) return [];
      const { data, error } = await supabase
        .from("friend_requests")
        .select("requester_id,recipient_id,requester_name,recipient_name")
        .or(`requester_id.eq.${me},recipient_id.eq.${me}`)
        .abortSignal(signal);
      if (error) throw error;
      return data;
    },
  });
  const requests: FriendRequest[] = query.isError ? [] : (query.data ?? []);
  return {
    incoming: requests.filter((item) => item.recipient_id === me),
    outgoing: requests.filter((item) => item.requester_id === me),
    ready: query.isSuccess,
    loading: !!me && query.isPending,
    error: query.isError,
    refreshing: query.isFetching,
    reload: query.refetch,
  };
}

export type Msg = {
  id: string;
  sender_id: string;
  recipient_id: string;
  sender_name: string;
  text: string;
  created_at: string;
};

export function usePosts(
  me: string | null,
  selected = "all",
  joined: readonly string[] = [],
  focusId?: string,
  audience?: "community" | "public" | "subscribers",
  followed: readonly string[] = [],
) {
  const [posts, setPosts] = useState<CPost[]>([]),
    [paging, setPaging] = useState({ key: "", page: 0 }),
    [hasMore, setHasMore] = useState(false),
    [loading, setLoading] = useState(false),
    [error, setError] = useState(""),
    [version, setVersion] = useState(0),
    [attempt, setAttempt] = useState(0);
  const followedKey = JSON.stringify(selected === "following" || selected === "all" ? followed : []),
    contextKey = JSON.stringify([
      me,
      selected,
      joined,
      followedKey,
      focusId,
      version,
      audience,
    ]);
  const [snapshotKey, setSnapshotKey] = useState("");
  const page = paging.key === contextKey ? paging.page : 0;
  useEffect(() => {
    let active = true;
    const request = new AbortController();
    setLoading(true);
    setError("");
    void (async () => {
      try {
        const scope = {
          p_owner: me,
          p_feed: selected,
          p_page: page,
          ...(audience ? { p_audience: audience } : {}),
        };
        const r = await supabase.rpc("read_trybe_feed", scope).abortSignal(request.signal);
        if (r.error) throw r.error;
        let rows = r.data.slice(0, 20);
        if (focusId && page === 0 && !rows.some((post) => post.id === focusId)) {
          const focus = await supabase.rpc("read_trybe_feed", {
            ...scope, p_focus: focusId,
          }).abortSignal(request.signal);
          if (focus.error) throw focus.error;
          rows = [...focus.data, ...rows];
        }
        const ids = rows.map((p) => p.id);
        const [l, c] = ids.length
          ? await Promise.all([
              supabase
                .from("post_likes")
                .select("post_id,user_id")
                .in("post_id", ids),
              supabase
                .from("post_comments")
                .select("id,post_id,author_id,author_name,text")
                .in("post_id", ids)
                .order("created_at"),
            ])
          : [
              { data: [], error: null },
              { data: [], error: null },
            ];
        if (l.error || c.error) throw l.error ?? c.error;
        if (!active) return;
        const mapped = rows.map((x) => ({
          ...x,
          likes: (l.data ?? []).filter((y) => y.post_id === x.id).length,
          liked:
            !!me &&
            (l.data ?? []).some((y) => y.post_id === x.id && y.user_id === me),
          comments: (c.data ?? []).filter((y) => y.post_id === x.id),
        }));
        setSnapshotKey(contextKey);
        setPosts((old) =>
          page === 0
            ? mapped
            : [
                ...old.filter((p) => !mapped.some((n) => n.id === p.id)),
                ...mapped,
              ],
        );
        setHasMore(r.data.length > 20);
      } catch {
        if (active) setError("Community posts could not load. Please retry.");
      } finally {
        if (active) setLoading(false);
      }
    })();
    return () => {
      active = false;
      request.abort();
    };
  }, [me, selected, page, focusId, contextKey, audience, attempt]);
  return {
    posts: snapshotKey === contextKey ? posts : [],
    reload: () => {
      setVersion((n) => n + 1);
    },
    hasMore: snapshotKey === contextKey && hasMore,
    loading,
    error,
    retry: () => setAttempt((n) => n + 1),
    loadMore: () => {
      if (snapshotKey === contextKey && !loading && hasMore && !error && page < 1000)
        setPaging({ key: contextKey, page: page + 1 });
    },
  };
}

export function useFriends(me: string | null) {
  const query = useQuery({
    queryKey: ["friendships", me],
    enabled: !!me,
    gcTime: 0,
    retry: false,
    refetchInterval: 5000,
    queryFn: async ({ signal }) => {
      if (!me) return [];
      const { data, error } = await supabase
        .from("friendships")
        .select("friend_id,friend_name,partner")
        .eq("user_id", me)
        .abortSignal(signal);
      if (error) throw error;
      return data;
    },
  });
  const friends: Friend[] = query.isError ? [] : (query.data ?? []);
  return {
    friends,
    ready: query.isSuccess,
    loading: !!me && query.isPending,
    error: query.isError,
    refreshing: query.isFetching,
    reload: query.refetch,
  };
}

export function usePartnerAlerts(me: string | null, partnerIds: string) {
  const { data, isError } = useQuery({
    queryKey: ["partner-alerts", me, partnerIds],
    enabled: !!me && !!partnerIds,
    gcTime: 0,
    retry: false,
    refetchInterval: 30000,
    queryFn: async ({ signal }) => {
      if (!me || !partnerIds) return [];
      const { data: reservations, error } = await supabase
        .rpc("partner_reservations")
        .abortSignal(signal);
      if (error) throw error;
      const authorized = new Set(partnerIds.split(","));
      const namesBySession = new Map<string, Set<string>>();
      for (const partner of reservations ?? []) {
        if (!authorized.has(partner.friend_id)) continue;
        const ids = Array.isArray(partner.reservations)
          ? partner.reservations
          : [];
        for (const id of ids) {
          if (typeof id !== "string") continue;
          if (!namesBySession.has(id)) namesBySession.set(id, new Set());
          namesBySession.get(id)!.add(partner.friend_name);
        }
      }
      if (!namesBySession.size) return [];
      const { data: sessions, error: sessionError } = await supabase
        .from("live_sessions")
        .select("id,title,starts_at,status")
        .in("id", [...namesBySession.keys()])
        .eq("status", "scheduled")
        .gte("starts_at", new Date().toISOString())
        .abortSignal(signal);
      if (sessionError) throw sessionError;
      return sessions.flatMap((session) =>
        [...(namesBySession.get(session.id) ?? [])].map((name) => ({
          name,
          title: session.title,
          when: new Date(session.starts_at).toLocaleString(),
        })),
      );
    },
  });
  return isError ? [] : (data ?? []);
}

export function useChat(me: string | null, other: string | null) {
  const { data, isError, isPending, isFetching, refetch } = useQuery({
    queryKey: ["friend-chat", me, other],
    enabled: !!me && !!other,
    gcTime: 0,
    retry: false,
    refetchInterval: 4000,
    queryFn: async ({ signal }) => {
      if (!me || !other) return [];
      const { data, error } = await supabase
        .from("messages")
        .select("*")
        .or(
          `and(sender_id.eq.${me},recipient_id.eq.${other}),and(sender_id.eq.${other},recipient_id.eq.${me})`,
        )
        .order("created_at")
        .abortSignal(signal);
      if (error) throw error;
      return data;
    },
  });
  useEffect(() => {
    if (!me || !other) return;
    const refresh = () => void refetch();
    const ch = supabase
      .channel(`chat-${me}-${other}`)
      .on(
        "postgres_changes",
        { event: "INSERT", schema: "public", table: "messages" },
        refresh,
      )
      .subscribe();
    return () => {
      void supabase.removeChannel(ch);
    };
  }, [me, other, refetch]);
  const msgs: Msg[] = isError ? [] : (data ?? []);
  return { msgs, isError, isPending: !!me && !!other && isPending, isFetching, refresh: refetch };
}
