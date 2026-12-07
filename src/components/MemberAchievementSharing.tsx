import { useRef, useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { z } from "zod";
import { supabase } from "@/integrations/supabase/client";

const audiences = ["friend", "partner", "trybe"] as const;
const audienceSchema = z.enum(audiences);
const shareOptionsSchema = z.object({
  friends: z.array(
    z.object({ id: z.string(), name: z.string(), partner: z.boolean() }),
  ),
  trybes: z.array(z.object({ id: z.string(), name: z.string() })),
  outgoing: z.array(
    z.object({
      id: z.string(),
      achievement: z.string(),
      audience: audienceSchema,
      targetName: z.string(),
    }),
  ),
  incoming: z.array(z.object({ id: z.string(), sender: z.string() })),
});

const audienceLabel = {
  friend: "Friend",
  partner: "Accountability partner",
  trybe: "Joined Trybe",
};

export function MemberAchievementSharing({
  owner,
  achievements,
}: {
  owner: string;
  achievements: ReadonlyArray<{ id: string; title: string }>;
}) {
  const cache = useQueryClient();
  const lock = useRef(false);
  const [open, setOpen] = useState(false);
  const [achievement, setAchievement] = useState("");
  const [audience, setAudience] =
    useState<(typeof audiences)[number]>("friend");
  const [target, setTarget] = useState("");
  const [pending, setPending] = useState(false);
  const [status, setStatus] = useState<{ error: boolean; text: string } | null>(
    null,
  );

  const key = ["earned-tryumph-shares", owner] as const;
  const sharing = useQuery({
    queryKey: key,
    enabled: open,
    gcTime: 0,
    retry: false,
    refetchInterval: open ? 5_000 : false,
    queryFn: async ({ signal }) => {
      const response = await supabase
        .rpc("my_earned_tryumph_share_options", { p_owner: owner })
        .abortSignal(signal);
      if (response.error) throw response.error;
      return shareOptionsSchema.parse(response.data);
    },
  });

  const options = sharing.isSuccess ? sharing.data : undefined;
  const targets =
    audience === "trybe"
      ? (options?.trybes ?? [])
      : (options?.friends ?? []).filter(
          (friend) => audience === "friend" || friend.partner,
        );
  const eligible =
    achievements.some((item) => item.id === achievement) &&
    targets.some((item) => item.id === target);

  async function update(shareId?: string) {
    if (lock.current || (!shareId && !eligible)) return;
    lock.current = true;
    setPending(true);
    setStatus(null);
    try {
      const result = shareId
        ? await supabase.rpc("withdraw_my_earned_tryumph_share", {
            p_owner: owner,
            p_share: shareId,
          })
        : await supabase.rpc("share_my_earned_tryumph", {
            p_owner: owner,
            p_achievement: achievement,
            p_audience: audience,
            p_target: target,
          });
      if (result.error) throw result.error;
      await cache.cancelQueries({ queryKey: key });
      if (shareId) {
        cache.setQueryData<z.infer<typeof shareOptionsSchema>>(
          key,
          (old) =>
            old && {
              ...old,
              outgoing: old.outgoing.filter((item) => item.id !== shareId),
            },
        );
      }
      await cache.invalidateQueries({ queryKey: key });
      setStatus({
        error: false,
        text: shareId
          ? "Celebration withdrawn."
          : "Generic celebration shared.",
      });
    } catch {
      setStatus({
        error: true,
        text: "Could not update sharing. Retry before relying on this change.",
      });
    } finally {
      lock.current = false;
      setPending(false);
    }
  }

  return (
    <details
      className="rounded border border-border p-3"
      onToggle={(event) => setOpen(event.currentTarget.open)}
    >
      <summary className="cursor-pointer font-medium">
        Share or manage a celebration
      </summary>
      {open && (
        <div className="mt-3 space-y-3">
          <p className="text-sm text-muted-foreground">
            Your awards start private. Sharing sends only “I reached a personal
            fitness milestone!” with your display name. Your award title, date,
            notes and fitness details stay private. You can withdraw a
            celebration, but someone may remember what they saw.
          </p>
          {sharing.isPending && <p role="status">Loading sharing options…</p>}
          {sharing.isError && (
            <p role="alert">
              Sharing options unavailable.{" "}
              <button
                type="button"
                className="underline"
                onClick={() => void sharing.refetch()}
              >
                Retry sharing options
              </button>
            </p>
          )}
          {options && (
            <>
              {achievements.length > 0 && (
                <form
                  className="grid gap-2"
                  onSubmit={(event) => {
                    event.preventDefault();
                    void update();
                  }}
                >
                  <label>
                    Earned Tryumph
                    <select
                      className="field"
                      value={achievement}
                      disabled={pending}
                      onChange={(event) =>
                        setAchievement(event.currentTarget.value)
                      }
                    >
                      <option value="">Choose an award</option>
                      {achievements.map((item) => (
                        <option key={item.id} value={item.id}>
                          {item.title}
                        </option>
                      ))}
                    </select>
                  </label>
                  <label>
                    Who can see this
                    <select
                      className="field"
                      value={audience}
                      disabled={pending}
                      onChange={(event) => {
                        setAudience(
                          audienceSchema.parse(event.currentTarget.value),
                        );
                        setTarget("");
                      }}
                    >
                      {audiences.map((item) => (
                        <option value={item} key={item}>
                          {audienceLabel[item]}
                        </option>
                      ))}
                    </select>
                  </label>
                  <label>
                    Share with
                    <select
                      className="field"
                      value={target}
                      disabled={pending || !targets.length}
                      onChange={(event) => setTarget(event.currentTarget.value)}
                    >
                      <option value="">
                        {targets.length
                          ? "Choose a recipient"
                          : "No eligible recipients"}
                      </option>
                      {targets.map((item) => (
                        <option value={item.id} key={item.id}>
                          {item.name}
                        </option>
                      ))}
                    </select>
                  </label>
                  <button
                    className="btn btn-outline justify-self-start"
                    type="submit"
                    disabled={pending || !eligible}
                  >
                    Share generic celebration
                  </button>
                </form>
              )}
              <h3 className="font-semibold">Celebrations you shared</h3>
              {options.outgoing.length ? (
                <ul className="space-y-2">
                  {options.outgoing.map((item) => (
                    <li
                      key={item.id}
                      className="flex flex-wrap items-center justify-between gap-2 rounded border border-border p-2"
                    >
                      <span>
                        {achievements.find(
                          (award) => award.id === item.achievement,
                        )?.title ?? "Earned Tryumph"}{" "}
                        · {item.targetName} ({audienceLabel[item.audience]})
                      </span>
                      <button
                        className="btn btn-outline"
                        type="button"
                        disabled={pending}
                        onClick={() => void update(item.id)}
                      >
                        Withdraw
                      </button>
                    </li>
                  ))}
                </ul>
              ) : (
                <p>No active celebrations shared.</p>
              )}
              <h3 className="font-semibold">Celebrations shared with you</h3>
              {options.incoming.length ? (
                <ul className="space-y-2">
                  {options.incoming.map((item) => (
                    <li
                      key={item.id}
                      className="rounded border border-border p-2"
                    >
                      <strong>{item.sender}</strong> reached a personal fitness
                      milestone!
                    </li>
                  ))}
                </ul>
              ) : (
                <p>No active celebrations shared with you.</p>
              )}
            </>
          )}
          {status && (
            <p role={status.error ? "alert" : "status"}>{status.text}</p>
          )}
        </div>
      )}
    </details>
  );
}
