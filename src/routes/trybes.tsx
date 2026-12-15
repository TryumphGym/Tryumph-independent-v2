import {SharedLiveReservations} from "@/components/LiveReservationSharing";
import { FriendSharedTrybes } from "@/components/MemberTrybeVisibility";
import { MemberPartnerDiscovery } from "@/components/MemberPartnerDiscovery";
import { FriendBiography } from "@/components/MemberBiography";
import { CommunityPostPhotos } from "@/components/CommunityPostPhotos";
import { CommunityFeedAd } from "@/components/CommunityFeedAd";
import { getCommunityAdSlot } from "@/lib/community-ads.functions";
import {
  CreatorMembership,
  CreatorVideos,
} from "@/components/CreatorMembership";
import { publishCreatorPost } from "@/lib/creator.functions";
import { createFileRoute, Link } from "@tanstack/react-router";
import { useQueryClient } from "@tanstack/react-query";
import {
  MessageCircle,
  Pin,
  Send,
  Trash2,
  UserPlus,
  Bell,
} from "lucide-react";
import { Fragment, useEffect, useRef, useState } from "react";
import { toast } from "sonner";
import { z } from "zod";
import {
  coachTrybeNames,
  goalTrybes,
  isPrivateTrybe,
  trybeName,
} from "@/lib/data";
import { useStore } from "@/lib/store";
import { Avatar, PageHeader } from "@/components/Avatar";
import { supabase } from "@/integrations/supabase/client";
import {
  useChat,
  useFriendRequests,
  useFriends,
  usePartnerAlerts,
  usePosts,
  useUserId,
} from "@/lib/community";
import { ProgramCatalog } from "@/components/ProgramCatalog";
import { filterLoadedTrybePosts, distinctTrybePlacements, followedTrainerIds } from "@/lib/trybe-feed";
import { Button } from "@/components/ui/button";
import { TrainerStorefront } from "@/components/TrainerStorefront";
import { useTrybePolls } from "@/lib/use-trybe-polls";
import { PollEditor, TrybePollCard } from "@/components/TrybePoll";
import { TrybeAdmission } from "@/components/TrybeAdmission";
import { TrybeInvitationInbox } from "@/components/TrybeInvitations";
import {
  CreateTrybe,
  TrybeDirectory,
  useMyModeratedTrybes,
  useMyTrybeGroups,
} from "@/components/TrybeGroups";
import { TrybeReply } from "@/components/TrybeReply";
import { TrybeReaction } from "@/components/TrybeReaction";
import { TrybeContentLink } from "@/components/TrybeContentLink";
import { parseTrybeContentLink, canonicalMessageContentLink } from "@/lib/trybe-content-reference";
import { TrybeMessageBody, TrybeProfile } from "@/components/TrybeProfile";
import { hiddenTrybePostsKey, TrybeModeration } from "@/components/TrybeModeration";
import { TrybeMemberRoster } from "@/components/TrybeMemberRoster";
import { TrybeOwnershipInbox } from "@/components/TrybeOwnershipTransfers";
import { ReportContent } from "@/components/ReportContent";

export const Route = createFileRoute("/trybes")({
  validateSearch: z.object({
    t: z.string().min(1).max(160).optional().catch(undefined),
    audience: z.enum(["community", "public", "subscribers"]).optional().catch(undefined),
    poll: z.string().uuid().optional(),
    member: z.string().uuid().optional(),
  }),
  head: () => ({
    meta: [
      { title: "Trybes Community — Tryumph Gym" },
      {
        name: "description",
        content:
          "Join trainer and goal-based Trybes, add friends and pair up with accountability partners.",
      },
      { property: "og:title", content: "Trybes Community — Tryumph Gym" },
      {
        property: "og:description",
        content:
          "Groups for every trainer and goal, with friends and accountability partners.",
      },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
    ],
  }),
  component: Trybes,
});

const announcementKind = "Trybe announcement";
const memberChallengeKind = "Challenge";
const memberAchievementKind = "Achievement";
const achievementMessage = "I reached a personal fitness milestone!";

function Trybes() {
  const me = useUserId();
  return <TrybesForAccount key={me ?? "signed-out"} me={me} />;
}

function TrybesForAccount({ me }: { me: string | null }) {
  const { t, audience, poll: focusedPoll, member:focusedMember } = Route.useSearch();
  const navigate = Route.useNavigate();
  const queryClient = useQueryClient();
  const { s, setExtra, saveProfile } = useStore();
  const accountReady = me !== null && s.signedIn && s.accountId === me;
  const memberGroups = useMyTrybeGroups(me);
  const moderatedGroups = useMyModeratedTrybes(me);
  const accessibleGroups = memberGroups.isError
    ? []
    : (memberGroups.data ?? []);
  const groupName = (id: string) =>
    accessibleGroups.find((group) => group.id === id)?.name ?? trybeName(id);
  const currentFriendAccount = useRef(me);
  useEffect(() => {
    currentFriendAccount.current = me;
    return () => {
      currentFriendAccount.current = null;
    };
  }, [me]);

  const friendshipQuery = useFriends(me);
  const requestQuery = useFriendRequests(me);
  const { friends, reload: reloadFriends } = friendshipQuery;
  const { incoming, outgoing, reload: reloadRequests } = requestQuery;
  const relationshipsReady = friendshipQuery.ready && requestQuery.ready;
  const [trybe, setTrybe] = useState(t ?? "all");
  const followingFeed = trybe === "following";
  const aggregateFeed = trybe === "all" || trybe === "discover" || followingFeed;
  const followed = me && accountReady ? followedTrainerIds(s.extra.followed) : [];
  const [savingFollow, setSavingFollow] = useState(false);
  const currentGroup = accessibleGroups.find((group) => group.id === trybe);
  const groupDescription =
    currentGroup?.description || goalTrybes.find((group) => group.id === trybe)?.desc;
  const audienceTab = trybe === t && trybe.startsWith("coach-")
    ? audience ?? "community" : "community";
  const [ownedGroups, setOwnedGroups] = useState<
      { id: string; name: string }[]
    >([]),
    [pollEditor, setPollEditor] = useState(false);
  useEffect(() => {
    let active = true;
    setOwnedGroups([]);
    setPollEditor(false);
    if (me)
      void supabase.rpc("poll_owned_trybes").then((r) => {
        if (active && !r.error) setOwnedGroups(r.data);
      });
    return () => {
      active = false;
    };
  }, [me]);
  useEffect(() => {
    let active = true;
    if (!focusedPoll) return;
    void supabase
      .from("posts")
      .select("trybe")
      .eq("id", focusedPoll)
      .maybeSingle()
      .then((r) => {
        if (active && !r.error && r.data) setTrybe(r.data.trybe);
      });
    return () => {
      active = false;
    };
  }, [focusedPoll, me]);
  const [postVisibility, setPostVisibility] = useState<
    "public" | "private" | "subscribers" | "both"
  >("private");
  const [joinedIds, setJoinedIds] = useState<string[]>([]);
  const [directoryCoaches, setDirectoryCoaches] = useState<
    { id: string; name: string }[]
  >([]);
  useEffect(() => {
    let active = true;
    void fetch("/api/public/trainers")
      .then((r) => (r.ok ? r.json() : { trainers: [] }))
      .then((v: { trainers?: { id: string; name: string }[] }) => {
        if (active)
          setDirectoryCoaches(
            (v.trainers ?? []).map((t) => ({
              id: `coach-${t.id}`,
              name: `${t.name}'s Trybe`,
            })),
          );
      })
      .catch(() => {});
    return () => {
      active = false;
    };
  }, []);
  const [membershipsReady, setMembershipsReady] = useState(false);
  const [membershipsUnavailable, setMembershipsUnavailable] = useState(false);
  const [membershipsVersion, setMembershipsVersion] = useState(0);
  useEffect(() => {
    const request = new AbortController();
    setMembershipsReady(false);
    setMembershipsUnavailable(false);
    if (!me) {
      setJoinedIds([]);
      setMembershipsReady(true);
      return;
    }
    void (async () => {
      try {
        const { data, error } = await supabase.from("trybe_memberships").select("trybe_id")
          .eq("user_id", me).abortSignal(request.signal);
        if (error || !Array.isArray(data)) throw new Error("Trybe memberships unavailable");
        if (request.signal.aborted) return;
        setJoinedIds(data.map((row) => row.trybe_id));
        setMembershipsReady(true);
      } catch {
        if (request.signal.aborted) return;
        setJoinedIds([]);
        setMembershipsUnavailable(true);
      }
    })();
    return () => request.abort();
  }, [me, membershipsVersion]);
  const changeMembership = async (id: string, join: boolean) => {
    if (!me || !accountReady || !membershipsReady || id === "all") return;
    const result = join
      ? await supabase
          .from("trybe_memberships")
          .insert({ user_id: me, trybe_id: id })
      : await supabase
          .from("trybe_memberships")
          .delete()
          .eq("user_id", me)
          .eq("trybe_id", id);
    if (result.error) {
      if (join && result.error.code === "23505") {
        setJoinedIds((old) => [...new Set([...old, id])]);
        return;
      }
      toast.error(`Could not update Trybe membership: ${result.error.message}`);
      return;
    }
    setJoinedIds((old) =>
      join ? [...new Set([...old, id])] : old.filter((x) => x !== id),
    );
    reload();
    void memberGroups.refetch();
  };
  const [text, setText] = useState("");
  const [sharedLink, setSharedLink] = useState("");
  const [kind, setKind] = useState("Goal");
  const posting = useRef(false);
  const [postingBusy,setPostingBusy] = useState(false);
  const [chat, setChat] = useState<{
    accountId: string;
    recipient: string;
  } | null>(null);
  const [draft, setDraft] = useState<{
    accountId: string;
    recipient: string;
    text: string;
  } | null>(null);
  const sendsInFlight = useRef(new Set<string>());
  const [sending, setSending] = useState<ReadonlySet<string>>(new Set());
  const [updatingPartner, setUpdatingPartner] = useState(false);
  const chatWith =
    chat?.accountId === me &&
    friends.some((friend) => friend.friend_id === chat.recipient)
      ? chat.recipient
      : null;
  const msg =
    draft?.accountId === me && draft.recipient === chatWith ? draft.text : "";
  const setMsg = (text: string) => {
    if (me && chatWith) setDraft({ accountId: me, recipient: chatWith, text });
  };
  const chatThread = useChat(me, chatWith);
  const { msgs, refresh: refreshChat } = chatThread;
  const canModeratePosts = (id: string) => Boolean(me && accountReady && (
    (s.role === "trainer" && id === `coach-${me}`) ||
    accessibleGroups.some((group) => group.id === id && group.is_owner) ||
    moderatedGroups.some((group) => group.id === id)
  ));
  const partners = friends.filter((f) => f.partner);
  const partnerIds = partners
    .map((p) => p.friend_id)
    .sort()
    .join(",");
  const alerts = usePartnerAlerts(me, partnerIds);
  // Private Trybes: posts are only ever visible to joined members.
  const canSee = (id: string) =>
    id === `coach-${me}` || !isPrivateTrybe(id) || joinedIds.includes(id);
  const locked = !aggregateFeed && !canSee(trybe);
  const effectiveMemberships =
    accountReady && s.role === "trainer" && me
      ? [...new Set([...joinedIds, `coach-${me}`])]
      : joinedIds;
  const {
    posts: all,
    reload,
    hasMore,
    loading: feedLoading,
    error: feedError,
    loadMore,
    retry: retryFeed,
  } = usePosts(
    me,
    trybe,
    effectiveMemberships,
    focusedPoll,
    trybe.startsWith("coach-") ? audienceTab : undefined,
    followed,
  );
  const pollState = useTrybePolls(
    all.filter((p) => p.kind === "Poll").map((p) => p.id),
  );
  const [adSlot, setAdSlot] =
    useState<Awaited<ReturnType<typeof getCommunityAdSlot>>>(null);
  const sortedPosts = [...all].sort(
    (a, b) => Number(!!b.is_pinned) - Number(!!a.is_pinned),
  );
  const posts = aggregateFeed ? distinctTrybePlacements(sortedPosts) : sortedPosts;
  const filterScope=JSON.stringify([me,trybe,audienceTab,focusedPoll]);
  const [feedFilter,setFeedFilter]=useState({scope:"",query:"",kind:"all"});
  const feedQuery=feedFilter.scope===filterScope?feedFilter.query:"";
  const feedKind=feedFilter.scope===filterScope?feedFilter.kind:"all";
  const displayedPosts=filterLoadedTrybePosts(posts,feedQuery,feedKind);
  const feedFiltered=!!feedQuery.trim()||feedKind!=="all";
  const updateFeedFilter=(query:string,kind:string)=>setFeedFilter({scope:filterScope,query,kind});
  useEffect(()=>{setFeedFilter({scope:filterScope,query:"",kind:"all"});},[filterScope]);
  const adPostIds = JSON.stringify(posts.slice(-20).map((p) => p.id));
  useEffect(() => {
    let active = true;
    setAdSlot(null);
    if (me)
      void getCommunityAdSlot({ data: { postIds: JSON.parse(adPostIds) } })
        .then((r) => {
          if (active) setAdSlot(r);
        })
        .catch(() => {});
    return () => {
      active = false;
    };
  }, [adPostIds, me, trybe]);
  const coaches = directoryCoaches;
  for (const c of coaches) coachTrybeNames[c.id] = c.name;
  const joined =
    joinedIds.includes(trybe) ||
    (accountReady && s.role === "trainer" && trybe === `coach-${me}`);
  const isFriend = (id: string | null) =>
    !!id &&
    (friends.some((f) => f.friend_id === id) ||
      incoming.some((r) => r.requester_id === id) ||
      outgoing.some((r) => r.recipient_id === id));
  // Never suggest partners based on private-Trybe activity.
  const suggestions = me && relationshipsReady
    ? [
        ...new Map(
          all
            .filter(
              (p) =>
                p.author_id &&
                p.author_id !== me &&
                !isFriend(p.author_id) &&
                p.visibility === "public" && !isPrivateTrybe(p.trybe),
            )
            .flatMap((p) =>
              p.author_id
                ? [
                    [
                      p.author_id,
                      { id: p.author_id, name: p.author_name, trybe: p.trybe },
                    ] as const,
                  ]
                : [],
            ),
        ).values(),
      ].slice(0, 6)
    : [];

  useEffect(() => {
    setTrybe(t ?? "all");
  }, [t]);
  useEffect(() => {
    setText("");
    setSharedLink("");
    setKind("Goal");
  }, [trybe, me]);

  const needAuth = (what: string) => {
    if (!accountReady || !me) {
      toast.error(`Sign in to ${what}.`);
      return true;
    }
    return false;
  };
  const target = trybe === "all" ? effectiveMemberships[0] : trybe;
  const subscriberFeed = trybe.startsWith("coach-") && audienceTab === "subscribers";
  const canPost =
    (!subscriberFeed || trybe === `coach-${me}`) &&
    !followingFeed && trybe !== "discover" &&
    membershipsReady &&
    (trybe === "all"
      ? effectiveMemberships.length > 0
      : joined || trybe === `coach-${me}`);
  const privatePost = target !== `coach-${me}` || postVisibility === "private";
  const canAnnounce = Boolean(privatePost && target === trybe && me && accountReady && (
    currentGroup?.is_owner || (s.role === "trainer" && target === `coach-${me}`)
  ));
  const isAnnouncement = canAnnounce && kind === announcementKind;
  const followTrainer = async (trainer: string) => {
    if (savingFollow || needAuth("follow trainers") || trainer === me) return;
    const shouldFollow = !followed.includes(trainer);
    setSavingFollow(true);
    try {
      await saveProfile((state) => {
        const ids = followedTrainerIds(state.extra.followed);
        return {
          ...state,
          extra: {
            ...state.extra,
            followed: shouldFollow
              ? [...new Set([...ids, trainer])]
              : ids.filter((id) => id !== trainer),
          },
        };
      });
      if (currentFriendAccount.current === me) reload();
    } catch {
      if (currentFriendAccount.current === me) toast.error("Could not update your followed trainers. Try again.");
    } finally {
      setSavingFollow(false);
    }
  };
  const joinTrybe = () => {
    if (needAuth("join a Trybe")) return;
    void changeMembership(trybe, true);
  };
  const post = async () => {
    if (posting.current) return;
    if (!privatePost && [memberChallengeKind,memberAchievementKind].includes(kind)) {
      toast.error("Choose members-only visibility for this post."); return;
    }
    const achievement = privatePost && kind === memberAchievementKind;
    const challenge = privatePost && kind === memberChallengeKind;
    if (needAuth("post") || (!achievement && !text.trim() && !(privatePost && sharedLink.trim()))) return;
    if (challenge && !text.trim()) { toast.error("Describe your challenge."); return; }
    if (achievement && !window.confirm("Share a generic milestone celebration with this Trybe? No private goal details will be included.")) return;
    if (!canPost || !target) {
      toast.error("Join this Trybe to post.");
      return;
    }
    if (isAnnouncement && !text.trim()) {
      toast.error("Write a message for your Trybe announcement.");
      return;
    }
    posting.current = true;
    setPostingBusy(true);
    try {
    if (target === `coach-${me}` && postVisibility !== "private") {
      try {
        await publishCreatorPost({
          data: { text: text.trim(), audience: postVisibility },
        });
        setText("");
        reload();
      } catch (error) {
        toast.error(error instanceof Error ? error.message : "Could not post");
      }
      return;
    }
    const reference = !achievement && sharedLink.trim() ? parseTrybeContentLink(sharedLink, window.location.origin) : null;
    if (!achievement && sharedLink.trim() && !reference) {
      toast.error("Enter a link to a Tryumph workout, program, trainer profile or live class.");
      return;
    }
    const { error } = await supabase.from("posts").insert({
      author_id: me,
      author_name: s.name,
      trybe: target,
      kind: kind === announcementKind && !isAnnouncement ? "Goal" : kind,
      text: achievement ? achievementMessage : text.trim(),
      visibility: "private",
      ...(reference && { shared_content_kind: reference.kind, shared_content_id: reference.id }),
    });
    if (error) {
      toast.error(reference ? "Could not share this content. Check that it is available in the Tryumph catalog." : "Couldn't post. Try again.");
      return;
    }
    setText("");
    setSharedLink("");
    reload();
    } catch { toast.error("Could not publish this post. Try again."); }
    finally { posting.current = false; setPostingBusy(false); }
  };
  const like = async (id: string, liked: boolean) => {
    if (needAuth("like posts") || !me) return;
    const postTrybe = all.find((post) => post.id === id)?.trybe;
    if (!postTrybe || (!effectiveMemberships.includes(postTrybe) &&
      !accessibleGroups.some((group) => group.id === postTrybe && group.is_owner))) {
      toast.error("Join this Trybe to react to its posts.");
      return;
    }
    try {
      const { error } = liked
        ? await supabase.from("post_likes").delete().eq("post_id", id).eq("user_id", me)
        : await supabase.from("post_likes").insert({ post_id: id, user_id: me });
      if (error && !(error.code === "23505" && !liked)) throw error;
      reload();
    } catch {
      toast.error("Couldn't update your reaction. Try again.");
    }
  };
  const reply = async (id: string, text: string) => {
    if (needAuth("reply") || !me) return false;
    if (!joinedIds.includes(all.find((post) => post.id === id)?.trybe ?? "")) {
      toast.error("Join this Trybe to comment.");
      return false;
    }
    try {
      const { error } = await supabase
        .from("post_comments")
        .insert({ post_id: id, author_id: me, author_name: s.name, text });
      if (error) throw error;
      reload();
      return true;
    } catch {
      toast.error("Could not send your reply. Please try again.");
      return false;
    }
  };
  const removeOwn = async (id: string) => {
    await supabase.rpc("delete_community_post", { p_post: id });
    reload();
  };
  const moderate = async (
    id: string,
    action: "pin" | "hide",
    value: boolean,
  ) => {
    if (!me) return;
    const { error } = await supabase.rpc("moderate_trybe_post", {
      p_post_id: id,
      p_action: action,
      p_value: value,
    });
    if (currentFriendAccount.current !== me) return;
    if (error) toast.error(error.message);
    else {
      reload();
      void queryClient.invalidateQueries({ queryKey: hiddenTrybePostsKey(me) });
    }
  };
  const addFriend = async (id: string, name: string) => {
    if (needAuth("send friend requests") || !relationshipsReady || id === me || isFriend(id)) return;
    const { error } = await supabase.from("friend_requests").insert({
      requester_id: me!,
      recipient_id: id,
      requester_name: s.name,
      recipient_name: name,
    });
    if (currentFriendAccount.current !== me) return;
    if (error) {
      toast.error(`Couldn't send friend request: ${error.message}`);
      return;
    }
    toast.success(`Friend request sent to ${name}`);
    void reloadRequests();
  };
  const respondToRequest = async (requesterId: string, accept: boolean) => {
    if (!me) return;
    const result = accept
      ? await supabase.rpc("accept_friend_request", {
          p_requester_id: requesterId,
        })
      : await supabase
          .from("friend_requests")
          .delete()
          .eq("requester_id", requesterId)
          .eq("recipient_id", me);
    if (currentFriendAccount.current !== me) return;
    if (result.error) {
      toast.error(
        `Couldn't ${accept ? "accept" : "decline"} request: ${result.error.message}`,
      );
      return;
    }
    toast.success(
      accept ? "Friend request accepted" : "Friend request declined",
    );
    void reloadRequests();
    void reloadFriends();
  };
  const unfriend = async (id: string, name: string) => {
    if (
      !me ||
      !window.confirm(
        `Remove ${name} from your friends? This also ends your accountability partnership.`,
      )
    )
      return;
    const { error } = await supabase.rpc("unfriend_user", { p_friend_id: id });
    if (currentFriendAccount.current !== me) return;
    if (error) {
      toast.error(`Couldn't unfriend ${name}: ${error.message}`);
      return;
    }
    setChat((current) =>
      current?.accountId === me && current.recipient === id ? null : current,
    );
    setDraft((current) =>
      current?.accountId === me && current.recipient === id ? null : current,
    );
    toast.success(`${name} removed from friends`);
    void reloadFriends();
    void reloadRequests();
  };
  const togglePartner = async (id: string, on: boolean) => {
    if (!me || updatingPartner) return;
    setUpdatingPartner(true);
    try {
      const { data, error } = await supabase
        .from("friendships")
        .update({ partner: !on })
        .eq("user_id", me)
        .eq("friend_id", id)
        .select("friend_id")
        .maybeSingle();
      if (currentFriendAccount.current !== me) return;
      if (error || !data)
        toast.error("Could not update this accountability partnership.");
      await reloadFriends();
    } finally {
      setUpdatingPartner(false);
    }
  };
  // Check-ins use the existing private, friend-only message channel. Never
  // expose a member's activity or goals without their choosing to share them.
  const prepareCheckIn = (
    kind: "showed-up" | "workout" | "goal" | "encourage",
  ) => {
    const templates = {
      "showed-up":
        "Checking in 💪 I showed up for myself today, and that counts!",
      workout: "Workout check-in 💪 Today I completed: ",
      goal: "My goal this week is: ",
      encourage:
        "Hey! Just checking in. How are you doing with your goals? You've got this! 💛",
    };
    setMsg(templates[kind]);
  };
  const send = async () => {
    if (!chatWith || !msg.trim() || !me || sendsInFlight.current.has(me)) return;
    sendsInFlight.current.add(me);
    setSending(new Set(sendsInFlight.current));
    try {
      const { error } = await supabase.from("messages").insert({
        sender_id: me,
        recipient_id: chatWith,
        sender_name: s.name,
        text: msg.trim(),
      });
      if (currentFriendAccount.current !== me) return;
      if (error) throw error;
      setDraft((current) =>
        current?.accountId === me &&
        current.recipient === chatWith &&
        current.text === msg
          ? null
          : current,
      );
      void refreshChat();
    } catch {
      if (currentFriendAccount.current === me) {
        toast.error("Could not send the message. Check your permissions and try again.");
      }
    } finally {
      sendsInFlight.current.delete(me);
      setSending(new Set(sendsInFlight.current));
    }
  };

  return (
    <div>
      <PageHeader
        eyebrow="Community"
        title={
          trybe === "all"
            ? "Your Trybe feed"
            : followingFeed
              ? "Following"
              : trybe === `coach-${me}` && s.role === "trainer"
                ? "My Trybe"
                : groupName(trybe)
        }
        sub={
          trybe === "all"
            ? "Updates from your Trybes, followed trainers and subscriber posts you can access."
            : followingFeed
              ? "Updates you can access from trainers you follow."
              : (groupDescription ?? "Classes, tips and encouragement with your coach.")
        }
      />
      {ownedGroups.length > 0 && (
        <nav className="mb-4 flex flex-wrap gap-2" aria-label="Trybes you own">
          {ownedGroups.map((g) => (
            <Link
              className="btn btn-outline"
              key={g.id}
              to="/trybes"
              search={{ t: g.id }}
            >
              {g.name}
            </Link>
          ))}
        </nav>
      )}
      {trybe === "all" ? (
        <>
          {me && accountReady && (
            <CreateTrybe
              key={`create:${me}`}
              onCreated={(id) => {
                if (currentFriendAccount.current !== me) return;
                setMembershipsVersion((n) => n + 1);
                void memberGroups.refetch();
                void navigate({ to: "/trybes", search: { t: id } });
              }}
            />
          )}
          {accessibleGroups.length > 0 && (
            <nav
              className="mb-4 flex flex-wrap gap-2"
              aria-label="Your member Trybes"
            >
              {accessibleGroups.map((group) => (
                <Link
                  className="btn btn-outline"
                  key={group.id}
                  to="/trybes"
                  search={{ t: group.id }}
                >
                  {group.name}
                </Link>
              ))}
            </nav>
          )}
          {me && accountReady && (
            <TrybeInvitationInbox
              key={`invitations:${me}`}
              accountId={me}
              onJoined={() => {
                if (currentFriendAccount.current !== me) return;
                setMembershipsVersion((n) => n + 1);
                reload();
                void memberGroups.refetch();
              }}
            />
          )}
          {me && accountReady && (
            <TrybeOwnershipInbox key={`ownership:${me}`} viewer={me} onAccepted={(id) => {
              if (currentFriendAccount.current !== me) return;
              void memberGroups.refetch();
              toast.success("You now own this Trybe.");
              void navigate({ to: "/trybes", search: { t: id } });
            }} />
          )}
          <details className="card mb-6 p-4">
            <summary className="cursor-pointer font-semibold">Find more Trybes to join <span className="text-sm font-normal text-muted-foreground">· Browse trainers and goals</span></summary>
            <div className="mt-4 flex flex-wrap gap-2">
            <TrybeDirectory accountId={me} />
            {coaches.map((c) => (
              <Button key={c.id} asChild variant="outline">
                <Link to="/trybes" search={{ t: c.id }}>
                  {c.name}
                </Link>
              </Button>
            ))}
            {goalTrybes.map((g) => (
              <Button key={g.id} asChild variant="outline">
                <Link to="/trybes" search={{ t: g.id }}>
                  {g.private ? "🔒 " : ""}
                  {g.name}
                </Link>
              </Button>
            ))}
            </div>
          </details>
        </>
      ) : (
        <Button asChild variant="ghost" className="mb-4">
          <Link to="/trybes" search={{}}>
            ← Your Trybe feed
          </Link>
        </Button>
      )}
      {trybe.startsWith("coach-") &&
        /^[0-9a-f-]{36}$/i.test(trybe.slice(6)) && (
          <>
            <TrainerStorefront trainerId={trybe.slice(6)} />
            <CreatorMembership trainerId={trybe.slice(6)} />
            <CreatorVideos trainerId={trybe.slice(6)} />
            <div className="mb-6">
              <ProgramCatalog trainerId={trybe.slice(6)} />
              <Link to="/programs" search={{trainer:trybe.slice(6)}} className="btn btn-outline mt-2">Browse this trainer’s programs</Link>
            </div>
            {me && me !== trybe.slice(6) && (
              <div className="mb-4">
                <ReportContent
                  targetType="trainer"
                  targetId={trybe.slice(6)}
                  label="Report this trainer"
                />
              </div>
            )}
          </>
        )}
      {!aggregateFeed && (
        <div className="card mb-6 flex flex-wrap items-center gap-3 p-4">
          <div className="flex-1">
            <p className="font-semibold">{groupName(trybe)}</p>
            <p className="text-sm text-muted-foreground">
              {groupDescription ??
                "Trainer-led group for classes, tips and encouragement."}
            </p>
          </div>
          {me && accountReady && trybe !== `coach-${me}` && coaches.some((coach) => coach.id === trybe) && (
            <button type="button" className="btn btn-outline" disabled={savingFollow}
              onClick={() => void followTrainer(trybe.slice(6))}>
              {followed.includes(trybe.slice(6)) ? "Unfollow trainer" : "Follow trainer"}
            </button>
          )}
          {me && accountReady && (joined || currentGroup?.is_owner || currentGroup) && <ReportContent targetType="trybe" targetId={trybe} label="Report this Trybe" />}
          <TrybeAdmission
            key={`admission:${trybe}`}
            trybe={trybe}
            signedIn={Boolean(me && accountReady)}
            joined={joined}
            membershipsReady={membershipsReady}
            {...(me && currentGroup?.is_owner
              ? { invitationOwner: { accountId: me, friends } }
              : {})}
            onOpenJoin={joinTrybe}
            onLeave={() => void changeMembership(trybe, false)}
            onMembershipChanged={() => {
              setMembershipsVersion((n) => n + 1);
              reload();
              void memberGroups.refetch();
            }}
          />
          {!trybe.startsWith("coach-") && (
            <TrybeProfile key={`profile:${trybe}`} trybe={trybe}
              accountId={me} owner={Boolean(currentGroup?.is_owner)} friends={friends}
              accessVersion={membershipsVersion} onShare={() => void refreshChat()} />
          )}
        </div>
      )}
      {me&&accountReady&&!aggregateFeed&&joined&&<SharedLiveReservations viewer={me} trybe={trybe}/>}
      {trybe.startsWith("coach-") && (
        <nav className="mb-4 flex flex-wrap gap-2 min-w-0" aria-label="Trybe audiences">
          {(["community", "public", "subscribers"] as const).map((tab) => (
            <button
              type="button"
              className={`chip max-w-full whitespace-normal ${audienceTab === tab ? "chip-active" : ""}`}
              key={tab}
              aria-pressed={audienceTab === tab}
              onClick={() => void navigate({ to: "/trybes", search: { t: trybe, audience: tab } })}
            >
              {tab === "community"
                ? "Free community"
                : tab === "public"
                  ? "Public"
                  : "Subscribers"}
            </button>
          ))}
        </nav>
      )}
      {subscriberFeed && (
        <p className="mb-4 text-sm text-muted-foreground">
          This feed is reserved for eligible subscribers to this trainer.
        </p>
      )}
      <nav className="mb-4 flex flex-wrap gap-2" aria-label="Community feeds">
        <Link className="btn btn-outline" to="/trybes" search={{ t: "discover" }}
          aria-current={trybe === "discover" ? "page" : undefined}>Public discovery</Link>
        <Link className="btn btn-outline" to="/trybes" search={{}}
          aria-current={trybe === "all" ? "page" : undefined}>Joined Trybes</Link>
        {me && accountReady && (
          <Link className="btn btn-outline" to="/trybes" search={{ t: "following" }}
            aria-current={followingFeed ? "page" : undefined}>Following</Link>
        )}
      </nav>
      <div className="grid items-start gap-6 lg:grid-cols-[minmax(0,1fr)_280px]">
        <section className="min-w-0 space-y-5" aria-label="Trybe feed" aria-busy={feedLoading}>
          {me && membershipsUnavailable && (
            <div className="flex flex-wrap items-center gap-2">
              <p role="alert" className="text-sm">Could not check your Trybe memberships.</p>
              <button className="btn btn-outline" type="button" onClick={() => setMembershipsVersion((n) => n + 1)}>
                Retry memberships
              </button>
            </div>
          )}
          {feedLoading && !feedError && <p role="status" className="text-sm text-muted-foreground">Loading Trybe posts…</p>}
          {me && accountReady && currentGroup?.is_owner && !trybe.startsWith("coach-") && (
            <TrybeMemberRoster trybe={trybe} viewer={me} key={`${me}:${trybe}:members`} />
          )}
          {me && canModeratePosts(trybe) && (
            <TrybeModeration trybe={trybe} viewer={me} key={`${me}:${trybe}`}
              onRestored={() => {
                if (currentFriendAccount.current === me) reload();
              }} />
          )}
          {ownedGroups.some((g) => g.id === target) && (
            <div>
              <button
                className="btn btn-outline"
                onClick={() => setPollEditor((v) => !v)}
              >
                {pollEditor ? "Cancel poll" : "Create a poll"}
              </button>
              {pollEditor && (
                <PollEditor
                  key={target}
                  trybe={target!}
                  onCancel={() => setPollEditor(false)}
                  onSaved={() => {
                    setPollEditor(false);
                    if (target)
                      setJoinedIds((old) => [...new Set([...old, target])]);
                    pollState.refresh();
                    reload();
                    toast.success("Poll published");
                  }}
                />
              )}
            </div>
          )}
          {(feedError || pollState.error) && (
            <p role="alert">
              {feedError || pollState.error}
              <button
                className="underline ml-2"
                onClick={() => {
                  if (feedError) retryFeed();
                  if (pollState.error) pollState.refresh();
                }}
              >
                Retry
              </button>
            </p>
          )}
          {canPost ? (
            <div className="card space-y-3 rounded-2xl p-4">
              <div className="flex items-center gap-3">
                <Avatar size="sm" initials={s.name.slice(0,2).toUpperCase()} />
                <div><p className="font-semibold">Share with your Trybe</p><p className="text-xs text-muted-foreground">Share a goal, a small win or ask for encouragement.</p></div>
              </div>
              {privatePost && kind === memberAchievementKind ? (
                <p role="status">{achievementMessage} Only this generic message will be shared.</p>
              ) : <textarea
                aria-label="Trybe post message"
                className="field min-h-20"
                placeholder={isAnnouncement ? "Write an announcement for your Trybe…" : "Share a goal, win or fail…"}
                maxLength={isAnnouncement || kind === memberChallengeKind ? 2000 : undefined}
                value={text}
                onChange={(ev) => setText(ev.target.value)}
              />}
              {privatePost && kind !== memberAchievementKind && (
                <label className="block text-sm">
                  Tryumph content link (optional)
                  <input type="text" className="field" maxLength={500} value={sharedLink}
                    onChange={(event) => setSharedLink(event.currentTarget.value)}
                    placeholder="Paste a workout, program, trainer profile or live class link" />
                </label>
              )}
              <div className="flex flex-wrap items-center gap-2">
                {["Goal", "Win", "Fail", ...(privatePost ? [memberChallengeKind, memberAchievementKind] : []), ...(canAnnounce ? [announcementKind] : [])].map((k) => (
                  <button
                    key={k}
                    type="button"
                    aria-pressed={kind === k}
                    className={`chip ${kind === k ? "chip-active" : ""}`}
                    onClick={() => setKind(k)}
                  >
                    {k === announcementKind ? "Announcement" : k}
                  </button>
                ))}
                {target === `coach-${me}` && (
                  <select
                    className="field"
                    aria-label="Post visibility"
                    value={postVisibility}
                    onChange={(event) => {
                      const next = event.currentTarget.value as typeof postVisibility;
                      setPostVisibility(next);
                      if (next !== "private" && [announcementKind, memberChallengeKind, memberAchievementKind].includes(kind)) setKind("Goal");
                    }}
                  >
                    <option value="private">Trybe members only</option>
                    <option value="public">Public</option>
                    <option value="subscribers">Subscribers Only</option>
                    <option value="both">
                      Both public and subscriber feeds
                    </option>
                  </select>
                )}
                <button className="btn btn-primary ml-auto" disabled={postingBusy} onClick={post}>
                  Post
                </button>
              </div>
            </div>
          ) : followingFeed || subscriberFeed ? null : locked ? (
            <div className="card space-y-3 p-6 text-center">
              <p className="text-lg font-semibold">
                🔒 Private & Confidential Trybe
              </p>
              <p className="text-sm text-muted-foreground">
                Discussions, wins and questions in this group are visible only
                to members. Use the membership controls above to request access.
              </p>
            </div>
          ) : (
            <div className="card flex flex-wrap items-center gap-3 p-4">
              <p className="flex-1 text-sm text-muted-foreground">
                {trybe === "all"
                  ? "Join a Trybe to see its updates and start posting."
                  : "🔒 Members can share wins, goals and questions."}
              </p>
            </div>
          )}
          {!locked && (
            <>
              {!aggregateFeed && (
                <div className="card p-5">
                  <p className="text-xs font-semibold uppercase tracking-wide text-primary">
                    📌 Pinned · Tryumph Gym
                  </p>
                  <p className="mt-2 font-semibold">
                    Welcome to the Trybe! Pick a prompt to start:
                  </p>
                  <div className="mt-3 flex flex-wrap gap-2">
                    {(
                      [
                        [
                          "Win",
                          "New parents: what's one small win from this week? 💪",
                        ],
                        [
                          "Goal",
                          "Naptime sweat check-in — did you get your 15 minutes in today?",
                        ],
                        [
                          "Win",
                          "Favorite quiet, apartment-friendly move? (No jumping allowed 😄)",
                        ],
                        [
                          "Goal",
                          "Introduce yourself: who's in your house and what's your fitness goal?",
                        ],
                      ] as const
                    ).map(([k, t]) => (
                      <button
                        key={t}
                        className="chip text-left"
                        onClick={() => {
                          setKind(k);
                          setText(t + "\n");
                        }}
                      >
                        {t}
                      </button>
                    ))}
                  </div>
                </div>
              )}
              <section className="card p-3 space-y-2" aria-label="Filter loaded Trybe posts">
                <label className="block text-sm">Search loaded posts<input className="field" type="search" maxLength={120} value={feedQuery} onChange={e=>updateFeedFilter(e.target.value,feedKind)}/></label>
                <label className="block text-sm">Post type<select className="field" value={feedKind} onChange={e=>updateFeedFilter(feedQuery,e.target.value)}><option value="all">All post types</option>{Array.from(new Set(posts.map(p=>p.kind.toLocaleLowerCase()))).sort().map(kind=><option key={kind} value={kind}>{kind==="text"?"Post":kind}</option>)}{feedKind!=="all"&&!posts.some(p=>p.kind.toLocaleLowerCase()===feedKind)&&<option value={feedKind}>{feedKind}</option>}</select></label>
                <p className="text-xs text-muted-foreground">Searches only posts already loaded in this feed. Your search stays on this device and never changes access. Load more posts to search additional available results.</p>
                {feedFiltered&&<><p role="status">{displayedPosts.length} matching loaded posts.</p><button type="button" className="btn btn-outline" onClick={()=>updateFeedFilter("","all")}>Clear post filters</button></>}
              </section>
              {feedFiltered&&!displayedPosts.length&&!feedLoading&&!feedError&&<p className="text-sm">No loaded posts match. Clear the filters or load more posts when available.</p>}
              {posts.length === 0 && !feedError && !feedLoading && (
                <p className="text-sm text-muted-foreground">
                  {followingFeed
                    ? followed.length
                      ? "No posts from your followed trainers are visible yet."
                      : "Follow a trainer from their Trybe to see their updates here."
                    : subscriberFeed
                      ? "No subscriber posts are available. An active membership that includes subscriber posts is required."
                      : "No posts here yet — be the first!"}
                </p>
              )}
              {displayedPosts.map((p) => (
                <Fragment key={p.id}>
                  <article id={`post-${p.id}`} className="card rounded-2xl border border-border p-5">
                    <div className="flex flex-wrap items-center gap-3">
                      <Avatar
                        size="sm"
                        initials={p.author_name.slice(0, 2).toUpperCase()}
                      />
                      <p className="font-semibold">
                        {p.official === true ? "Tryumph Gym" : p.author_name}
                      </p>
                      {p.official === true && (
                        <span className="chip chip-active">
                          Official announcement
                        </span>
                      )}
                      {!p.official &&
                        p.author_id &&
                        p.author_id !== me &&
                        relationshipsReady &&
                        !isFriend(p.author_id) && (
                          <button
                            className="flex items-center gap-1 text-xs text-primary"
                            onClick={() =>
                              addFriend(p.author_id!, p.author_name)
                            }
                          >
                            <UserPlus className="h-3 w-3" />
                            Add friend
                          </button>
                        )}
                      {isFriend(p.author_id) && (
                        <span className="text-xs text-muted-foreground">
                          Friend
                        </span>
                      )}
                      <span className="chip">
                        {p.kind.toLowerCase() === "text" ? "Post" : p.kind}
                      </span>
                      {p.is_pinned && (
                        <span className="chip chip-active">📌 Pinned</span>
                      )}
                      <span className="ml-auto text-xs text-muted-foreground">
                        {groupName(p.trybe)}
                      </span>
                    </div>
                    {!p.official && me && p.author_id && p.author_id !== me && (
                      <ReportContent
                        targetType="user"
                        targetId={p.author_id}
                        label="Report user"
                      />
                    )}
                    {p.kind === "Poll" ? (
                      pollState.polls[p.id] ? (
                        <TrybePollCard
                          poll={pollState.polls[p.id]!}
                          onUpdate={pollState.update}
                          onRefresh={pollState.refresh}
                        />
                      ) : (
                        <p role="status">
                          {pollState.error
                            ? "Poll unavailable."
                            : "Loading poll…"}
                        </p>
                      )
                    ) : (
                      p.text && <p className="mt-3 break-words whitespace-pre-wrap">{p.text}</p>
                    )}
                    <TrybeContentLink kind={p.shared_content_kind} id={p.shared_content_id} />
                    <CommunityPostPhotos
                      postId={p.id}
                      canEdit={p.author_id === me && p.kind !== "Poll" && p.kind !== memberAchievementKind}
                      onChange={reload}
                    />
                    {me && p.author_id !== me && (
                      <ReportContent
                        targetType="post"
                        targetId={p.id}
                        label="Report post"
                      />
                    )}
                    <div className="mt-4 flex flex-wrap items-center gap-5 border-y border-border py-3 text-sm text-muted-foreground">
                      <TrybeReaction liked={p.liked} count={p.likes} toggle={() => like(p.id, p.liked)} />
                      <span className="flex items-center gap-1">
                        <MessageCircle className="h-4 w-4" />
                        {p.comments.length} {p.comments.length === 1 ? "Comment" : "Comments"}
                      </span>
                      {p.author_id && p.author_id === me && (
                        <button
                          className="ml-auto flex items-center gap-1"
                          onClick={() => removeOwn(p.id)}
                        >
                          <Trash2 className="h-4 w-4" />
                          Delete
                        </button>
                      )}
                      {canModeratePosts(p.trybe) &&
                        p.author_id !== me && (
                          <>
                            <button
                              className="ml-auto flex items-center gap-1"
                              onClick={() =>
                                void moderate(p.id, "pin", !p.is_pinned)
                              }
                            >
                              <Pin className="h-4 w-4" />
                              {p.is_pinned ? "Unpin" : "Pin"}
                            </button>
                            <button
                              className="flex items-center gap-1 text-destructive"
                              onClick={() => void moderate(p.id, "hide", true)}
                            >
                              <Trash2 className="h-4 w-4" />
                              Hide
                            </button>
                          </>
                        )}
                    </div>
                    {p.comments.map((c) => (
                      <div
                        key={c.id}
                        className="mt-2 flex items-center gap-2 rounded-lg bg-secondary px-3 py-2 text-sm"
                      >
                        <span>
                          <b>{c.author_name}:</b> {c.text}
                        </span>
                        {me && c.author_id !== me && (
                          <ReportContent
                            targetType="user"
                            targetId={c.author_id}
                            label="Report user"
                          />
                        )}
                        {me && c.author_id !== me && (
                          <ReportContent
                            targetType="comment"
                            targetId={c.id}
                            label="Report comment"
                          />
                        )}
                        {relationshipsReady && c.author_id !== me && !isFriend(c.author_id) && (
                          <button
                            className="ml-auto text-xs text-primary"
                            onClick={() =>
                              addFriend(c.author_id, c.author_name)
                            }
                          >
                            Add friend
                          </button>
                        )}
                      </div>
                    ))}
                    <TrybeReply send={(text) => reply(p.id, text)} />
                  </article>
                  {!feedFiltered && adSlot?.afterPost === p.id && (
                    <CommunityFeedAd creative={adSlot.creative} />
                  )}
                </Fragment>
              ))}
            </>
          )}
          {hasMore && !locked && !feedError && (
            <button
              className="btn btn-outline"
              disabled={feedLoading}
              onClick={loadMore}
            >
              {feedLoading ? "Loading…" : "Load more posts"}
            </button>
          )}
        </section>
        <aside className="space-y-4">
          {me && accountReady && s.role==="member" && s.accountId===me && <MemberPartnerDiscovery owner={me} onRequest={addFriend} focusedMember={focusedMember}/>}
          <div className="card p-5">
            <p className="eyebrow">Discover public community connections</p>
            {!me && (
              <p className="mt-2 text-sm text-muted-foreground">
                Sign in to meet members and pair up.
              </p>
            )}
            {me && relationshipsReady && suggestions.length === 0 && (
              <p className="mt-2 text-sm text-muted-foreground">
                No public community connections to suggest yet. You can also choose to join the voluntary accountability directory.
              </p>
            )}
            <ul className="mt-3 space-y-2">
              {suggestions.map((u) => (
                <li key={u.id} className="flex items-center gap-2 text-sm">
                  <Avatar
                    size="sm"
                    initials={u.name.slice(0, 2).toUpperCase()}
                  />
                  <span className="flex-1">
                    {u.name}
                    <span className="block text-xs text-muted-foreground">
                      Active in {trybeName(u.trybe)}
                    </span>
                  </span>
                  <button
                    className="chip"
                    onClick={() => addFriend(u.id, u.name)}
                  >
                    <UserPlus className="h-3 w-3" />
                    Add
                  </button>
                  {me && u.id !== me && <ReportContent targetType="user" targetId={u.id} label="Report user"/>}
                </li>
              ))}
            </ul>
          </div>
          <div className="card p-5">
            <p className="eyebrow">
              Friend requests{" "}
              {incoming.length > 0 ? `(${incoming.length})` : ""}
            </p>
            {requestQuery.loading && <p role="status">Loading friend requests…</p>}
            {requestQuery.error && (
              <div role="alert" className="mt-2 space-y-2">
                <p>Could not load friend requests.</p>
                <button type="button" className="btn btn-outline" disabled={requestQuery.refreshing}
                  onClick={() => void reloadRequests()}>Retry friend requests</button>
              </div>
            )}
            {!me && <p className="mt-2 text-sm text-muted-foreground">Sign in to see your friend requests.</p>}
            {requestQuery.ready && incoming.length === 0 && (
              <p className="mt-2 text-sm text-muted-foreground">
                No pending requests.
              </p>
            )}
            <ul className="mt-3 space-y-3">
              {incoming.map((request) => (
                <li
                  key={request.requester_id}
                  className="flex flex-wrap items-center gap-2 text-sm"
                >
                  <span className="flex-1">{request.requester_name}</span>
                  {me && request.requester_id !== me && <ReportContent targetType="user" targetId={request.requester_id} label="Report requester"/>}
                  <button
                    className="btn btn-primary"
                    onClick={() =>
                      void respondToRequest(request.requester_id, true)
                    }
                  >
                    Accept
                  </button>
                  <button
                    className="btn btn-outline"
                    onClick={() =>
                      void respondToRequest(request.requester_id, false)
                    }
                  >
                    Decline
                  </button>
                </li>
              ))}
            </ul>
            {outgoing.length > 0 && (
              <>
                <p className="eyebrow mt-4">Sent requests</p>
                <ul className="mt-2 space-y-2 text-sm">
                  {outgoing.map((request) => (
                    <li key={request.recipient_id}>
                      {request.recipient_name} · Pending
                    </li>
                  ))}
                </ul>
              </>
            )}
          </div>
          <div className="card p-5">
            <p className="eyebrow">Friends</p>
            {friendshipQuery.loading && <p role="status">Loading friends…</p>}
            {friendshipQuery.error && (
              <div role="alert" className="mt-2 space-y-2">
                <p>Could not load your friends.</p>
                <button type="button" className="btn btn-outline" disabled={friendshipQuery.refreshing}
                  onClick={() => void reloadFriends()}>Retry friends</button>
              </div>
            )}
            {!me && <p className="mt-2 text-sm text-muted-foreground">Sign in to see your friends.</p>}
            {friendshipQuery.ready && friends.length === 0 && (
              <p className="mt-2 text-sm text-muted-foreground">
                Send friend requests from suggestions, posts and replies. Once
                accepted, tap "Make partner" to get a private chat and alerts
                when they reserve a live.
              </p>
            )}
            <ul className="mt-3 space-y-2">
              {friends.map((f) => (
                <li
                  key={f.friend_id}
                  className="flex flex-wrap items-center gap-2 text-sm"
                >
                  <Avatar
                    size="sm"
                    initials={f.friend_name.slice(0, 2).toUpperCase()}
                  />
                  {f.friend_name}
                  {me && <><FriendBiography key={`${me}:${f.friend_id}`} memberId={f.friend_id} /><FriendSharedTrybes key={`shared-trybes:${me}:${f.friend_id}`} viewer={me} memberId={f.friend_id}/></>}
                  {me && f.friend_id !== me && (
                    <ReportContent
                      targetType="user"
                      targetId={f.friend_id}
                      label="Report user"
                    />
                  )}
                  <button
                    className={`ml-auto chip ${f.partner ? "chip-active" : ""}`}
                    disabled={updatingPartner}
                    aria-pressed={f.partner}
                    onClick={() => void togglePartner(f.friend_id, f.partner)}
                  >
                    {f.partner ? "Partner ✓" : "Make partner"}
                  </button>
                  <button
                    type="button"
                    className="chip text-destructive"
                    onClick={() => void unfriend(f.friend_id, f.friend_name)}
                  >
                    Unfriend
                  </button>
                </li>
              ))}
            </ul>
          </div>
          {partners.length > 0 && (
            <div className="card p-5">
              <p className="eyebrow">Partner alerts</p>
              {alerts.length === 0 && (
                <p className="mt-2 text-sm text-muted-foreground">
                  When a partner who has also added you reserves a live class,
                  it shows up here.
                </p>
              )}
              <ul className="mt-2 space-y-2 text-sm">
                {alerts.map((a, i) => (
                  <li key={i} className="flex gap-2">
                    <Bell className="mt-0.5 h-4 w-4 shrink-0 text-primary" />
                    <span>
                      <b>{a.name}</b> reserved {a.title} ({a.when}).{" "}
                      <Link to="/live" className="text-primary">
                        Join them
                      </Link>
                    </span>
                  </li>
                ))}
              </ul>
            </div>
          )}
          {friends.length > 0 && (
            <div id="trybe-messages" className="card scroll-mt-24 p-5">
              <p className="eyebrow">Messages</p>
              <p className="mt-1 text-xs text-muted-foreground">
                Private conversations with accepted friends. Accountability
                partners are marked below.
              </p>
              <div className="mt-2 flex flex-wrap gap-2">
                {friends.map((p) => (
                  <button
                    key={p.friend_id}
                    type="button"
                    aria-pressed={chatWith === p.friend_id}
                    className={`chip ${chatWith === p.friend_id ? "chip-active" : ""}`}
                    onClick={() => {
                      if (me && p.friend_id !== chatWith) {
                        setChat({ accountId: me, recipient: p.friend_id });
                        setDraft(null);
                      }
                    }}
                  >
                    {p.friend_name}
                    {p.partner ? " · Partner" : ""}
                  </button>
                ))}
              </div>
              {chatWith && (
                <>
                  {chatWith !== me && (
                    <div className="mt-2">
                      <ReportContent
                        targetType="user"
                        targetId={chatWith}
                        label="Report chat partner"
                      />
                    </div>
                  )}
                  <div role="region" aria-label="Friend conversation" aria-busy={chatThread.isPending}
                    className="mt-3 max-h-48 space-y-2 overflow-y-auto" tabIndex={0}>
                    {chatThread.isPending && <p role="status">Loading conversation…</p>}
                    {chatThread.isError && (
                      <div role="alert">
                        <p>Could not load this conversation.</p>
                        <button type="button" className="btn btn-outline" disabled={chatThread.isFetching}
                          onClick={() => void refreshChat()}>Retry conversation</button>
                      </div>
                    )}
                    {!chatThread.isPending && !chatThread.isError && msgs.length === 0 && (
                      <p className="text-sm text-muted-foreground">
                        Start your conversation 💪
                      </p>
                    )}
                    {msgs.map((c) => (
                      <p
                        key={c.id}
                        className={`break-words rounded-lg px-3 py-2 text-sm [overflow-wrap:anywhere] ${c.sender_id === me ? "ml-6 bg-primary/15" : "mr-6 bg-secondary"}`}
                      >
                        {c.sender_id !== me && <b>{c.sender_name}: </b>}
                        <TrybeMessageBody text={c.text} />
                      </p>
                    ))}
                  </div>
                  <div className="mt-3 space-y-1">
                    <button type="button" className="chip" onClick={() => setMsg(achievementMessage)}>Share an achievement</button>
                    <p className="text-xs text-muted-foreground">Prepares a generic celebration for this friend. Review it and choose Send to share; no private measurements are included automatically.</p>
                  </div>
                  {partners.some((p) => p.friend_id === chatWith) && (
                    <div className="mt-3 space-y-2" aria-label="Accountability check-ins">
                      <p className="text-xs text-muted-foreground">
                        Share a check-in with your partner. Showing up counts even without a workout; only send what you're comfortable sharing.
                      </p>
                      <div className="flex flex-wrap gap-2">
                        <button type="button" className="chip" onClick={() => prepareCheckIn("showed-up")}>I showed up</button>
                        <button type="button" className="chip" onClick={() => prepareCheckIn("workout")}>Workout check-in</button>
                        <button type="button" className="chip" onClick={() => prepareCheckIn("goal")}>Share a goal</button>
                        <button type="button" className="chip" onClick={() => prepareCheckIn("encourage")}>Encourage partner</button>
                      </div>
                    </div>
                  )}
                  <details className="mt-3 space-y-2">
                    <summary className="cursor-pointer font-medium">Share a workout, program, class or trainer</summary>
                    <form className="flex flex-wrap items-end gap-2" onSubmit={event => {
                      event.preventDefault();
                      const value = new FormData(event.currentTarget).get("contentLink");
                      const reference = typeof value === "string" ? canonicalMessageContentLink(value, window.location.origin) : null;
                      if (!reference) { toast.error("Choose a valid Tryumph content link."); return; }
                      setMsg(reference);
                      event.currentTarget.reset();
                    }}>
                      <label className="grid gap-1">Tryumph content link<input className="field" name="contentLink" maxLength={500} required /></label>
                      <button type="submit" className="btn btn-outline">Prepare link</button>
                    </form>
                    <p className="text-xs text-muted-foreground">Review the link and choose Send. A shared link does not grant access, enroll anyone or reserve a class.</p>
                  </details>
                  <form className="mt-3 flex gap-2" onSubmit={(event) => {
                    event.preventDefault();
                    void send();
                  }}>
                    <input
                      className="field min-w-0"
                      value={msg}
                      maxLength={2000}
                      onChange={(ev) => setMsg(ev.target.value)}
                      aria-label="Private message"
                      placeholder="Message…"
                    />
                    <button type="submit" className="btn btn-primary shrink-0"
                      disabled={!msg.trim() || !me || sending.has(me)}
                      aria-label={me && sending.has(me) ? "Sending message" : "Send message"}>
                      <Send className="h-4 w-4" aria-hidden="true" />
                    </button>
                  </form>
                </>
              )}
            </div>
          )}
        </aside>
      </div>
    </div>
  );
}
