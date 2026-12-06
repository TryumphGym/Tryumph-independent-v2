import { useState, type FormEvent } from "react";
import { useMutation, useQuery } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import type { Json } from "@/integrations/supabase/types";
import { trybeName } from "@/lib/data";
import {
  asLocalCalendarInput,
  readLocalCalendarDate,
} from "@/lib/member-calendar";

type Audience = "community" | "public" | "subscribers" | "both";
type Target = { trybe: string; audience: Audience };
type Placement = Target & { id: string; text: string; editable: boolean };
type SaveAction = "draft" | "publish" | "schedule";
const audienceLabels: Record<Audience, string> = {
  community: "Joined Trybe members",
  public: "Public",
  subscribers: "Eligible subscribers",
  both: "Public and subscriber views",
};

function readTarget(value: Json): Target | null {
  if (
    !value ||
    typeof value !== "object" ||
    Array.isArray(value) ||
    typeof value["trybe"] !== "string" ||
    typeof value["audience"] !== "string" ||
    !Object.hasOwn(audienceLabels, value["audience"])
  )
    return null;
  return { trybe: value["trybe"], audience: value["audience"] as Audience };
}

function readTargets(value: Json) {
  return Array.isArray(value)
    ? value.flatMap((entry) => readTarget(entry) ?? [])
    : [];
}

function readPlacements(value: Json): Placement[] {
  if (!Array.isArray(value)) return [];
  return value.flatMap((entry) => {
    const target = readTarget(entry);
    if (
      !target ||
      !entry ||
      typeof entry !== "object" ||
      Array.isArray(entry) ||
      typeof entry["id"] !== "string" ||
      typeof entry["text"] !== "string"
    )
      return [];
    return [
      {
        ...target,
        id: entry["id"],
        text: entry["text"],
        editable: entry["editable"] === true,
      },
    ];
  });
}

function publicAudience(target: Target) {
  return target.audience === "public" || target.audience === "both";
}

function PublicContentConfirmation({
  checked,
  onChange,
}: {
  checked: boolean;
  onChange: (checked: boolean) => void;
}) {
  return (
    <label className="flex items-start gap-2 text-sm">
      <input
        className="mt-1"
        type="checkbox"
        checked={checked}
        onChange={(event) => onChange(event.currentTarget.checked)}
      />
      Anyone can read a public placement. I confirm this text contains no
      exclusive content or private information.
    </label>
  );
}

export function CreatorTrybePublisher({ viewer }: { viewer: string }) {
  const [id, setId] = useState<string>(() => crypto.randomUUID());
  const [body, setBody] = useState("");
  const [placements, setPlacements] = useState<Target[]>([]);
  const [activeDraft, setActiveDraft] = useState(false);
  const [publicConfirmed, setPublicConfirmed] = useState(false);
  const [scheduleAt, setScheduleAt] = useState("");
  const targets = useQuery({
    queryKey: ["creator-trybe-targets", viewer],
    gcTime: 0,
    retry: false,
    queryFn: async ({ signal }) => {
      const result = await supabase
        .rpc("my_creator_trybe_targets")
        .abortSignal(signal);
      if (result.error) throw result.error;
      return result.data;
    },
  });
  const publications = useQuery({
    queryKey: ["creator-trybe-publications", viewer],
    gcTime: 0,
    retry: false,
    queryFn: async ({ signal }) => {
      const result = await supabase
        .rpc("list_creator_trybe_publications")
        .abortSignal(signal);
      if (result.error) throw result.error;
      return result.data;
    },
  });
  const options = targets.isSuccess ? targets.data : [];
  const hasPublic = placements.some(publicAudience);
  const groups = new Map(
    options.map((option) => [
      option.trybe_id,
      option.name ?? trybeName(option.trybe_id),
    ]),
  );
  const groupName = (group: string) => groups.get(group) ?? trybeName(group);
  function resetDraft() {
    setId(crypto.randomUUID());
    setBody("");
    setPlacements([]);
    setActiveDraft(false);
    setPublicConfirmed(false);
    setScheduleAt("");
  }
  const save = useMutation({
    mutationFn: async (action: SaveAction) => {
      const post = {
        p_id: id,
        p_body: body,
        p_targets: placements,
        p_confirm_public: publicConfirmed,
      };
      const date =
        action === "schedule" ? readLocalCalendarDate(scheduleAt) : null;
      if (action === "schedule" && (!date || date.getTime() <= Date.now())) {
        throw new Error("Select a future publication date.");
      }
      const result = date
        ? await supabase.rpc("schedule_creator_trybe_publication", {
            ...post,
            p_scheduled_at: date.toISOString(),
          })
        : await supabase.rpc("save_creator_trybe_publication", {
            ...post,
            p_publish: action === "publish",
          });
      if (result.error) throw new Error(result.error.message);
      return action;
    },
    onSuccess: async (action) => {
      if (action !== "draft") resetDraft();
      else {
        setActiveDraft(true);
        setScheduleAt("");
      }
      await publications.refetch();
    },
  });
  const cancel = useMutation({
    mutationFn: async (publicationId: string) => {
      const result = await supabase.rpc("cancel_creator_trybe_schedule", {
        p_id: publicationId,
      });
      if (result.error) throw new Error(result.error.message);
    },
    onSuccess: async (_, publicationId) => {
      if (publicationId === id) setScheduleAt("");
      await publications.refetch();
    },
  });

  const busy = save.isPending || cancel.isPending;
  const valid =
    body.trim().length > 0 && placements.length > 0 && targets.isSuccess;
  const onPublish = (event: FormEvent) => {
    event.preventDefault();
    if (valid && !busy && (!hasPublic || publicConfirmed))
      save.mutate("publish");
  };
  return (
    <div className="space-y-4">
      <section
        className="card space-y-3 p-5"
        aria-label="Multi-Trybe publishing"
      >
        <h2 className="text-xl font-bold">Publish to your Trybes</h2>
        <p className="text-sm text-muted-foreground">
          Choose up to twelve Trybes and the audience for each. Each Trybe keeps
          its own comments and reactions.
        </p>
        {targets.isPending && (
          <p role="status">Loading your publishing destinations…</p>
        )}
        {targets.isError && (
          <p role="alert">
            Could not load publishing destinations.{" "}
            <button
              type="button"
              className="underline"
              onClick={() => void targets.refetch()}
            >
              Retry
            </button>
          </p>
        )}
        {targets.isSuccess && options.length === 0 && (
          <p>Current trainer verification is required to publish.</p>
        )}
        {options.length > 0 && (
          <form className="space-y-3" onSubmit={onPublish}>
            <label className="block">
              Post text
              <textarea
                className="field"
                value={body}
                maxLength={2000}
                required
                disabled={busy}
                onChange={(event) => {
                  setBody(event.currentTarget.value);
                  setPublicConfirmed(false);
                }}
              />
            </label>
            <fieldset className="space-y-2" disabled={busy}>
              <legend className="font-semibold">Trybe destinations</legend>
              {options.map((option) => {
                const name = groupName(option.trybe_id);
                const selected = placements.find(
                  (item) => item.trybe === option.trybe_id,
                );
                return (
                  <div
                    className="flex flex-wrap items-center gap-3"
                    key={option.trybe_id}
                  >
                    <label className="flex items-center gap-2">
                      <input
                        type="checkbox"
                        checked={!!selected}
                        disabled={!selected && placements.length >= 12}
                        onChange={(event) => {
                          setPublicConfirmed(false);
                          setPlacements(
                            event.currentTarget.checked
                              ? [
                                  ...placements,
                                  {
                                    trybe: option.trybe_id,
                                    audience: "community",
                                  },
                                ]
                              : placements.filter(
                                  (item) => item.trybe !== option.trybe_id,
                                ),
                          );
                        }}
                      />
                      {name}
                    </label>
                    {selected && (
                      <select
                        aria-label={`Audience for ${name}`}
                        className="field"
                        value={selected.audience}
                        onChange={(event) => {
                          const audience = event.currentTarget
                            .value as Audience;
                          setPublicConfirmed(false);
                          setPlacements(
                            placements.map((item) =>
                              item.trybe === option.trybe_id
                                ? { ...item, audience }
                                : item,
                            ),
                          );
                        }}
                      >
                        <option value="community">
                          {audienceLabels.community}
                        </option>
                        {option.public_allowed && (
                          <option value="public">
                            {audienceLabels.public}
                          </option>
                        )}
                        {option.subscribers_allowed && (
                          <>
                            <option value="subscribers">
                              {audienceLabels.subscribers}
                            </option>
                            <option value="both">{audienceLabels.both}</option>
                          </>
                        )}
                      </select>
                    )}
                  </div>
                );
              })}
            </fieldset>
            {hasPublic && (
              <PublicContentConfirmation
                checked={publicConfirmed}
                onChange={setPublicConfirmed}
              />
            )}
            {save.isError && <p role="alert">{save.error.message}</p>}
            {save.isSuccess && (
              <p role="status">
                {save.data === "publish"
                  ? "Post published to the selected Trybes."
                  : save.data === "schedule"
                    ? "Post scheduled."
                    : "Draft saved."}
              </p>
            )}
            <label className="block">
              Schedule for later (local time)
              <input
                type="datetime-local"
                className="field"
                value={scheduleAt}
                disabled={busy}
                onChange={(event) => setScheduleAt(event.currentTarget.value)}
              />
            </label>
            <div className="flex flex-wrap gap-2">
              <button
                type="button"
                className="btn btn-outline"
                disabled={!valid || busy}
                onClick={() => save.mutate("draft")}
              >
                Save draft
              </button>
              <button
                type="button"
                className="btn btn-outline"
                disabled={
                  !valid ||
                  !scheduleAt ||
                  busy ||
                  (hasPublic && !publicConfirmed)
                }
                onClick={() => save.mutate("schedule")}
              >
                Schedule post
              </button>
              <button
                type="submit"
                className="btn btn-primary"
                disabled={!valid || busy || (hasPublic && !publicConfirmed)}
              >
                Publish now
              </button>
              {activeDraft && (
                <button
                  type="button"
                  className="btn btn-ghost"
                  disabled={busy}
                  onClick={() => {
                    resetDraft();
                    save.reset();
                  }}
                >
                  Start a new post
                </button>
              )}
            </div>
          </form>
        )}
      </section>
      <section
        className="card space-y-2 p-5"
        aria-label="Drafts, scheduled posts, and published placements"
      >
        <h2 className="text-xl font-bold">
          Drafts, scheduled posts, and published posts
        </h2>
        {cancel.isError && (
          <p role="alert">
            Could not cancel this schedule. Please refresh and try again.
          </p>
        )}
        {cancel.isSuccess && (
          <p role="status">Schedule canceled. The post is still a draft.</p>
        )}
        {publications.isPending && (
          <p role="status">Loading your recent posts…</p>
        )}
        {publications.isError && (
          <p role="alert">
            Could not load recent posts.{" "}
            <button
              type="button"
              className="underline"
              onClick={() => void publications.refetch()}
            >
              Retry
            </button>
          </p>
        )}
        {publications.isSuccess && publications.data.length === 0 && (
          <p>Your saved drafts and published posts will appear here.</p>
        )}
        {publications.isSuccess &&
          publications.data.map((publication) => (
            <details className="rounded border p-3" key={publication.id}>
              <summary className="cursor-pointer font-semibold">
                {publication.published_at
                  ? "Published"
                  : publication.scheduled_at
                    ? "Scheduled"
                    : "Draft"}{" "}
                · {publication.body.slice(0, 72)}
              </summary>
              {publication.published_at ? (
                <PlacementEditor
                  key={publication.id}
                  id={publication.id}
                  placements={readPlacements(publication.placements)}
                  nameFor={groupName}
                  onEdited={() => {
                    void publications.refetch();
                  }}
                />
              ) : (
                <div className="space-y-2">
                  {publication.scheduled_at && (
                    <p>
                      Scheduled for{" "}
                      {new Date(publication.scheduled_at).toLocaleString()}.
                    </p>
                  )}
                  {publication.schedule_error && (
                    <p>
                      {publication.schedule_error === "daily_limit"
                        ? "The daily posting limit was reached. This item is back in drafts."
                        : "Publishing authorization changed. Review the destinations or verification before publishing."}
                    </p>
                  )}
                  <button
                    type="button"
                    className="btn btn-outline mt-2"
                    disabled={busy || !targets.isSuccess}
                    onClick={() => {
                      setId(publication.id);
                      setBody(publication.body);
                      setPlacements(
                        readTargets(publication.targets).filter((item) =>
                          options.some(
                            (option) =>
                              option.trybe_id === item.trybe &&
                              (item.audience === "community" ||
                                (item.audience === "public" &&
                                  option.public_allowed) ||
                                ((item.audience === "subscribers" ||
                                  item.audience === "both") &&
                                  option.subscribers_allowed)),
                          ),
                        ),
                      );
                      setActiveDraft(true);
                      setPublicConfirmed(false);
                      setScheduleAt(
                        publication.scheduled_at
                          ? asLocalCalendarInput(publication.scheduled_at)
                          : "",
                      );
                      save.reset();
                    }}
                  >
                    {publication.scheduled_at
                      ? "Edit scheduled post"
                      : "Resume draft"}
                  </button>
                  {publication.scheduled_at && (
                    <button
                      type="button"
                      className="btn btn-ghost"
                      disabled={busy}
                      onClick={() => cancel.mutate(publication.id)}
                    >
                      Cancel schedule
                    </button>
                  )}
                </div>
              )}
            </details>
          ))}
      </section>
    </div>
  );
}

function PlacementEditor({
  id,
  placements,
  nameFor,
  onEdited,
}: {
  id: string;
  placements: Placement[];
  nameFor: (id: string) => string;
  onEdited: () => void;
}) {
  const editable = placements.filter((placement) => placement.editable);
  const [selected, setSelected] = useState("");
  const [text, setText] = useState("");
  const [confirmed, setConfirmed] = useState(false);
  const candidates =
    selected === "all"
      ? editable
      : editable.filter((placement) => placement.id === selected);
  const requiresConfirmation = candidates.some(publicAudience);
  const save = useMutation({
    mutationFn: async () => {
      const result = await supabase.rpc("edit_creator_trybe_placements", {
        p_id: id,
        p_post: selected === "all" ? null : selected,
        p_body: text,
        p_confirm_public: confirmed,
      });
      if (result.error) throw new Error(result.error.message);
      return result.data;
    },
    onSuccess: onEdited,
  });
  return (
    <div className="mt-3 space-y-2">
      <ul className="space-y-1 text-sm">
        {placements.map((placement) => (
          <li key={placement.id}>
            <span className="font-semibold">{nameFor(placement.trybe)}</span> ·{" "}
            {audienceLabels[placement.audience]}
            {!placement.editable && " · Unavailable to edit"}
            <p>{placement.text}</p>
          </li>
        ))}
      </ul>
      {editable.length === 0 ? (
        <p>No placements are available to edit.</p>
      ) : (
        <form
          className="space-y-2"
          onSubmit={(event) => {
            event.preventDefault();
            if (selected && text.trim() && (!requiresConfirmation || confirmed))
              save.mutate();
          }}
        >
          <label className="block">
            Placement to edit
            <select
              className="field"
              value={selected}
              disabled={save.isPending}
              onChange={(event) => {
                const next = event.currentTarget.value;
                setSelected(next);
                setText(
                  editable.find((placement) => placement.id === next)?.text ??
                    "",
                );
                setConfirmed(false);
                save.reset();
              }}
            >
              <option value="">Choose a placement</option>
              {editable.map((placement) => (
                <option key={placement.id} value={placement.id}>
                  {nameFor(placement.trybe)}
                </option>
              ))}
              {editable.length > 1 && (
                <option value="all">All authorized placements</option>
              )}
            </select>
          </label>
          {selected && (
            <>
              <label className="block">
                Updated text
                <textarea
                  className="field"
                  value={text}
                  maxLength={2000}
                  disabled={save.isPending}
                  onChange={(event) => {
                    setText(event.currentTarget.value);
                    setConfirmed(false);
                  }}
                />
              </label>
              {requiresConfirmation && (
                <PublicContentConfirmation
                  checked={confirmed}
                  onChange={setConfirmed}
                />
              )}
              <button
                type="submit"
                className="btn btn-primary"
                disabled={
                  save.isPending ||
                  !text.trim() ||
                  !candidates.length ||
                  (requiresConfirmation && !confirmed)
                }
              >
                Save placement edits
              </button>
            </>
          )}
          {save.isError && <p role="alert">{save.error.message}</p>}
          {save.isSuccess && (
            <p role="status">
              {save.data} placement{save.data === 1 ? "" : "s"} updated.
            </p>
          )}
        </form>
      )}
    </div>
  );
}
