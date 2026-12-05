import { useState } from "react";
import { useInfiniteQuery, useMutation } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { TrybeOwnershipOfferControls } from "./TrybeOwnershipTransfers";

const PAGE_SIZE = 50;

export function TrybeMemberRoster({
  trybe,
  viewer,
}: {
  trybe: string;
  viewer: string;
}) {
  const [open, setOpen] = useState(false);
  const [manageOwnership, setManageOwnership] = useState(false);
  const [confirmation, setConfirmation] = useState<{
    id: string;
    name: string;
  } | null>(null);
  const roster = useInfiniteQuery({
    queryKey: ["trybe-member-roster", viewer, trybe],
    initialPageParam: "",
    enabled: open,
    gcTime: 0,
    retry: false,
    queryFn: async ({ signal, pageParam }) => {
      const result = await supabase
        .rpc("list_my_trybe_member_roster", {
          p_trybe: trybe,
          ...(pageParam ? { p_after: pageParam } : {}),
        })
        .abortSignal(signal);
      if (result.error) throw result.error;
      return result.data;
    },
    getNextPageParam: (page) =>
      page.length > PAGE_SIZE ? page[PAGE_SIZE - 1]?.user_id : undefined,
  });
  const change = useMutation({
    mutationFn: async ({
      person,
      remove,
    }: {
      person: string;
      remove: boolean;
    }) => {
      const result = await supabase.rpc("set_trybe_member_removal", {
        p_trybe: trybe,
        p_member: person,
        p_remove: remove,
      });
      if (result.error) throw result.error;
      return result.data;
    },
    onSuccess: async () => {
      setConfirmation(null);
      await roster.refetch();
    },
  });
  const moderator = useMutation({
    mutationFn: async ({
      person,
      enabled,
    }: {
      person: string;
      enabled: boolean;
    }) => {
      const result = await supabase.rpc("set_trybe_post_moderator", {
        p_trybe: trybe,
        p_member: person,
        p_enabled: enabled,
      });
      if (result.error) throw result.error;
      return enabled;
    },
    onSuccess: async () => {
      await roster.refetch();
    },
  });
  const members = roster.isError
    ? []
    : (roster.data?.pages.flatMap((page) => page.slice(0, PAGE_SIZE)) ?? []);
  return (
    <details
      className="card space-y-3 p-4"
      onToggle={(event) => setOpen(event.currentTarget.open)}
    >
      <summary className="cursor-pointer font-semibold">
        Manage Trybe members
      </summary>
      <p className="text-sm text-muted-foreground">
        Removing someone ends their membership. Allowing rejoin lets them use
        the usual admission process again.
      </p>
      {open && roster.isPending && <p role="status">Loading Trybe members…</p>}
      {roster.isError && (
        <p role="alert">
          The member list could not load.{" "}
          <button
            type="button"
            className="underline"
            onClick={() => void roster.refetch()}
          >
            Retry
          </button>
        </p>
      )}
      {change.isError && (
        <p role="alert">Could not update this member. Please try again.</p>
      )}
      {change.isSuccess && (
        <p role="status">
          {change.data
            ? "Member removed."
            : "Rejoining allowed. Membership will require a new join."}
        </p>
      )}
      {moderator.isError && (
        <p role="alert">Could not update post moderation access. Try again.</p>
      )}
      {moderator.isSuccess && (
        <p role="status">
          {moderator.data
            ? "Post moderation granted."
            : "Post moderation revoked."}
        </p>
      )}
      {roster.isSuccess && members.length === 0 && (
        <p>No members to manage yet.</p>
      )}
      {members.map((member) => (
        <div className="flex flex-wrap items-center gap-2" key={member.user_id}>
          <span>
            {member.display_name}
            {member.removed ? " · Removed" : ""}
          </span>
          {!member.removed && (
            <button
              type="button"
              className="btn btn-outline"
              disabled={change.isPending || moderator.isPending}
              aria-label={`${member.post_moderator ? "Revoke" : "Grant"} post moderation for ${member.display_name}`}
              onClick={() =>
                moderator.mutate({
                  person: member.user_id,
                  enabled: !member.post_moderator,
                })
              }
            >
              {member.post_moderator
                ? "Revoke post moderation"
                : "Grant post moderation"}
            </button>
          )}
          {member.removed ? (
            <button
              type="button"
              className="btn btn-outline"
              disabled={change.isPending}
              aria-label={`Allow ${member.display_name} to rejoin`}
              onClick={() =>
                change.mutate({ person: member.user_id, remove: false })
              }
            >
              Allow rejoin
            </button>
          ) : (
            <button
              type="button"
              className="btn btn-outline"
              disabled={change.isPending}
              aria-label={`Remove ${member.display_name} from this Trybe`}
              onClick={() => {
                change.reset();
                setConfirmation({
                  id: member.user_id,
                  name: member.display_name,
                });
              }}
            >
              Remove
            </button>
          )}
        </div>
      ))}
      {confirmation && (
        <fieldset className="rounded border p-3">
          <legend className="font-semibold">Remove {confirmation.name}?</legend>
          <p>This blocks rejoining until you allow it.</p>
          <button
            type="button"
            className="btn btn-outline"
            disabled={change.isPending}
            onClick={() =>
              change.mutate({ person: confirmation.id, remove: true })
            }
          >
            Confirm removal
          </button>{" "}
          <button
            type="button"
            className="btn btn-ghost"
            disabled={change.isPending}
            onClick={() => setConfirmation(null)}
          >
            Cancel
          </button>
        </fieldset>
      )}
      {roster.hasNextPage && (
        <button
          type="button"
          className="btn btn-outline"
          disabled={roster.isFetchingNextPage}
          onClick={() => void roster.fetchNextPage()}
        >
          {roster.isFetchingNextPage ? "Loading…" : "More members"}
        </button>
      )}
      <button type="button" className="btn btn-outline" aria-expanded={manageOwnership}
        onClick={() => setManageOwnership((wasOpen) => !wasOpen)}>
        Manage ownership transfer
      </button>
      {manageOwnership && (
        <TrybeOwnershipOfferControls viewer={viewer} trybe={trybe}
          candidates={members.filter((member) => !member.removed)} />
      )}
    </details>
  );
}
