import { z } from "zod";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useState } from "react";
import { supabase } from "@/integrations/supabase/client";

const topics = {
  weight_patterns: "Weight trends",
  strength: "Strength and muscle",
  recovery: "Recovery",
  consistency: "Consistency",
  non_scale_progress: "Non-scale progress",
  core_observations: "Core observations",
};
type Topic = keyof typeof topics;
const topicList = Object.entries(topics);

function TopicOptions({ allowCore = true }: { allowCore?: boolean } = {}) {
  return topicList.filter(([value]) => allowCore || value !== "core_observations").map(([value, label]) => (
    <option key={value} value={value}>
      {label}
    </option>
  ));
}

function Sources({ urls }: { urls: string[] }) {
  return (
    <ul className="list-disc pl-5">
      {urls.map((url, index) => (
        <li key={`${index}:${url}`} className="break-all">
          <a
            className="underline"
            href={url}
            target="_blank"
            rel="noopener noreferrer"
          >
            {url}
          </a>
        </li>
      ))}
    </ul>
  );
}

const topicsByGoal: Partial<Record<string, Topic>> = {
  "Lose weight": "weight_patterns",
  "Build muscle & tone": "strength",
  "Build strength": "strength",
  "Strengthen core": "core_observations",
  "Build a habit": "consistency",
  "Functional fitness": "non_scale_progress",
  "Endurance": "recovery",
  "Run a 5K": "recovery",
  "Run a 10K": "recovery",
  "Run a half-marathon": "recovery",
  "Run a marathon": "recovery",
};

export function MemberEducation({ userId, goals = [] }: { userId: string; goals?: readonly string[] }) {
  return <MemberEducationForAccount key={userId} userId={userId} goals={goals} />;
}

function MemberEducationForAccount({ userId, goals }: { userId: string; goals: readonly string[] }) {
  const [topic, setTopic] = useState<Topic | "">("");
  const suggestions = [...new Set(goals.map((goal) => Object.hasOwn(topicsByGoal, goal) ? topicsByGoal[goal] : undefined))]
    .filter((item): item is Topic => item !== undefined);
  const query = useQuery({
    queryKey: ["member-education", userId, topic],
    retry: false,
    enabled: topic !== "",
    gcTime: 0,
    queryFn: async ({ signal }) => {
      const { data, error } = await supabase
        .rpc("read_member_education", { p_topic: topic })
        .abortSignal(signal);
      if (error) throw error;
      return data;
    },
  });
  return (
    <section
      className="card mb-6 space-y-3 p-5"
      aria-label="Learn about fitness progress"
    >
      <h2 className="text-lg font-semibold">Learn about fitness progress</h2>
      {suggestions.length > 0 && <div className="space-y-2">
        <p className="text-sm">Topics related to your saved goals</p>
        <div className="flex flex-wrap gap-2">{suggestions.map((suggestion) => (
          <button type="button" className="btn btn-outline" key={suggestion}
            aria-pressed={topic === suggestion} onClick={() => setTopic(suggestion)}>{topics[suggestion]}</button>
        ))}</div>
      </div>}
      <label className="block">
        Choose a topic
        <select
          className="field"
          value={topic}
          onChange={(event) =>
            setTopic(event.currentTarget.value as Topic | "")
          }
        >
          <option value="">Select a topic</option>
          <TopicOptions />
        </select>
      </label>
      {topic && query.isPending && <p role="status">Loading resources…</p>}
      {query.isError && <div className="space-y-2">
        <p role="alert">Could not load reviewed resources.</p>
        <button type="button" className="btn btn-outline" onClick={() => void query.refetch()}>
          Retry resources
        </button>
      </div>}
      {query.isSuccess && query.data.length === 0 && (
        <p role="status">No reviewed resources are available for this topic yet.</p>
      )}
      {query.isSuccess && query.data.map((article) => (
        <article key={article.id} className="space-y-2 rounded border p-3">
          <h3 className="font-semibold">{article.title}</h3>
          <p className="whitespace-pre-wrap break-words">{article.body}</p>
          <h4 className="text-sm font-semibold">Sources</h4>
          <Sources urls={article.sources} />
        </article>
      ))}
    </section>
  );
}

type Draft = {
  topic: Topic;
  review_scope: "fitness_education" | "clinical_education";
  title: string;
  body: string;
  sources: string[];
};
const deskItem = z.object({
  id: z.uuid(),
  revision: z.uuid(),
  topic: z.enum(Object.keys(topics) as Topic[]),
  review_scope: z.enum(["fitness_education", "clinical_education"]),
  title: z.string(),
  body: z.string(),
  sources: z.array(z.string()),
  state: z.enum(["draft", "in_review", "approved", "changes_requested", "published", "withdrawn"]),
  review_note: z.string(),
  can_edit: z.boolean(),
  can_review: z.boolean(),
  can_publish: z.boolean(),
  can_withdraw: z.boolean(),
});
const desk = z.object({
  editor: z.boolean(),
  reviewer: z.boolean(),
  author_scopes: z.array(z.enum(["fitness_education", "clinical_education"])).optional(),
  items: z.array(deskItem),
});
type DeskItem = z.infer<typeof deskItem>;
type Mutation =
  | { action: "save"; id: string | null; draft: Draft; submit: boolean }
  | { action: "review"; item: DeskItem; approve: boolean; note: string }
  | { action: "publish"; item: DeskItem; publish: boolean };
const emptyDraft: Draft = {
  topic: "consistency",
  review_scope: "fitness_education",
  title: "",
  body: "",
  sources: [],
};

export function MemberEducationDesk({
  userId,
  editorView = false,
}: {
  userId: string;
  editorView?: boolean;
}) {
  return <EducationDeskForAccount key={userId} userId={userId} editorView={editorView} />;
}

function EducationDeskForAccount({ userId, editorView }: { userId: string; editorView: boolean }) {
  const client = useQueryClient();
  const key = ["member-education-desk", userId];
  const [show, setShow] = useState(editorView);
  const [editing, setEditing] = useState<string | null>();
  const [draft, setDraft] = useState(emptyDraft);
  const [sourceText, setSourceText] = useState("");
  const [notes, setNotes] = useState<Record<string, string>>({});
  const query = useQuery({
    queryKey: key,
    gcTime: 0,
    enabled: show,
    queryFn: async ({ signal }) => {
      const { data, error } = await supabase
        .rpc("read_member_education_desk")
        .abortSignal(signal);
      if (error) throw error;
      return desk.parse(data);
    },
  });
  const availableDesk = query.isSuccess ? query.data : undefined;
  const scopes = availableDesk?.author_scopes ?? (availableDesk?.editor ? ["fitness_education", "clinical_education"] : []);
  const canAuthor = scopes.length > 0;
  const fitnessScope = scopes.includes("fitness_education");
  const clinicalScope = scopes.includes("clinical_education");
  const mutation = useMutation({
    mutationFn: async (operation: Mutation) => {
      const auth = await supabase.auth.getUser();
      if (auth.error || auth.data.user?.id !== userId)
        throw new Error("Account changed");
      const result =
        operation.action === "save"
          ? await supabase.rpc("save_member_education_draft", {
              ...(operation.id ? { p_id: operation.id } : { p_id: null }),
              p_topic: operation.draft.topic,
              p_scope: operation.draft.review_scope,
              p_title: operation.draft.title,
              p_body: operation.draft.body,
              p_sources: operation.draft.sources,
              p_submit: operation.submit,
            })
          : operation.action === "review"
            ? await supabase.rpc("review_member_education", {
                p_id: operation.item.id,
                p_revision: operation.item.revision,
                p_approve: operation.approve,
                p_note: operation.note,
              })
            : await supabase.rpc("set_member_education_publication", {
                p_id: operation.item.id,
                p_revision: operation.item.revision,
                p_publish: operation.publish,
              });
      if (result.error) throw result.error;
    },
    onSuccess: async (_, operation) => {
      if (operation.action === "save") setEditing(undefined);
      if (operation.action === "review")
        setNotes((current) => ({ ...current, [operation.item.id]: "" }));
      await Promise.all([
        client.invalidateQueries({ queryKey: key }),
        client.invalidateQueries({ queryKey: ["member-education"] }),
      ]);
    },
  });
  function openDraft(item?: DeskItem) {
    setEditing(item?.id ?? null);
    setDraft(item ?? { ...emptyDraft, review_scope: fitnessScope ? "fitness_education" : "clinical_education" });
    setSourceText(item?.sources.join("\n") ?? "");
    mutation.reset();
  }
  function save(submit: boolean) {
    if (!canAuthor || editing === undefined || mutation.isPending) return;
    mutation.mutate({
      action: "save",
      id: editing,
      draft: {
        ...draft,
        review_scope:
          draft.topic === "core_observations"
            ? "clinical_education"
            : draft.review_scope,
        sources: sourceText
          .split(/\r?\n/)
          .map((url) => url.trim())
          .filter(Boolean),
      },
      submit,
    });
  }
  return (
    <section
      className="card mb-6 space-y-3 p-5"
      aria-label="Fitness education review"
    >
      <h2 className="text-lg font-semibold">Fitness education review</h2>
      {!editorView && (
        <button
          type="button"
          className="btn btn-outline"
          onClick={() => setShow((value) => !value)}
        >
          {show ? "Close education review" : "Open reviewer workspace"}
        </button>
      )}
      {show && query.isPending && (
        <p role="status">Loading the review workspace…</p>
      )}
      {show && query.isError && (
        <div className="space-y-2">
          <p role="alert">Could not load the education review workspace.</p>
          <button
            type="button"
            className="btn btn-outline"
            onClick={() => void query.refetch()}
          >
            Retry review workspace
          </button>
        </div>
      )}
      {show && availableDesk && !(canAuthor || availableDesk.reviewer) && (
        <p>Contribution and review access require verified qualifications in the relevant scope.</p>
      )}
      {show && canAuthor && editing === undefined && (
        <button
          type="button"
          className="btn btn-outline"
          onClick={() => openDraft()}
        >
          Create resource draft
        </button>
      )}
      {show && canAuthor && editing !== undefined && (
        <form
          className="space-y-2"
          onSubmit={(event) => {
            event.preventDefault();
            save(false);
          }}
        >
          <label className="block">
            Topic
            <select
              className="field"
              value={draft.topic}
              onChange={(event) =>
                setDraft({
                  ...draft,
                  topic: event.currentTarget.value as Topic,
                })
              }
            >
              <TopicOptions allowCore={clinicalScope} />
            </select>
          </label>
          <label className="block">
            Required review scope
            <select
              className="field"
              disabled={draft.topic === "core_observations"}
              value={
                draft.topic === "core_observations"
                  ? "clinical_education"
                  : draft.review_scope
              }
              onChange={(event) =>
                setDraft({
                  ...draft,
                  review_scope: event.currentTarget
                    .value as Draft["review_scope"],
                })
              }
            >
              {fitnessScope && <option value="fitness_education">Fitness education</option>}
              {clinicalScope && <option value="clinical_education">Clinical education</option>}
            </select>
          </label>
          <label className="block">
            Resource title
            <input
              className="field"
              value={draft.title}
              maxLength={120}
              onChange={(event) =>
                setDraft({ ...draft, title: event.currentTarget.value })
              }
            />
          </label>
          <label className="block">
            Resource text
            <textarea
              className="field"
              value={draft.body}
              maxLength={6000}
              onChange={(event) =>
                setDraft({ ...draft, body: event.currentTarget.value })
              }
            />
          </label>
          <label className="block">
            Evidence links, one HTTPS URL per line
            <textarea
              className="field"
              value={sourceText}
              maxLength={3005}
              onChange={(event) => setSourceText(event.currentTarget.value)}
            />
          </label>
          <div className="flex flex-wrap gap-2">
            <button className="btn btn-outline" disabled={mutation.isPending}>
              Save draft
            </button>
            <button
              type="button"
              className="btn btn-primary"
              disabled={mutation.isPending}
              onClick={() => save(true)}
            >
              Submit for qualified review
            </button>
            <button
              type="button"
              className="btn btn-ghost"
              disabled={mutation.isPending}
              onClick={() => setEditing(undefined)}
            >
              Cancel
            </button>
          </div>
        </form>
      )}
      {show && mutation.isError && (
        <p role="alert">
          Could not update this resource. Retry after checking its current
          status.
        </p>
      )}
      {show && mutation.isSuccess && <p role="status">Resource updated.</p>}
      {show &&
        availableDesk?.items.map((item) => (
          <article key={item.id} className="space-y-2 rounded border p-3">
            <h3 className="font-semibold">{item.title}</h3>
            <p className="text-sm">
              {topics[item.topic]} · {item.state.replaceAll("_", " ")}
            </p>
            <p className="text-sm">{item.review_scope.replaceAll("_", " ")}</p>
            <p className="whitespace-pre-wrap break-words">{item.body}</p>
            <Sources urls={item.sources} />
            {item.review_note && <p>Review note: {item.review_note}</p>}
            {item.can_edit && (
              <button
                type="button"
                className="btn btn-outline"
                onClick={() => openDraft(item)}
              >
                Revise draft
              </button>
            )}
            {item.can_review && (
              <div className="space-y-2">
                <label className="block">
                  Qualified review note
                  <textarea
                    className="field"
                    maxLength={1000}
                    value={notes[item.id] ?? ""}
                    onChange={(event) => {
                      const note = event.currentTarget.value;
                      setNotes((current) => ({ ...current, [item.id]: note }));
                    }}
                  />
                </label>
                <div className="flex flex-wrap gap-2">
                  {[true, false].map((approve) => (
                    <button
                      key={String(approve)}
                      type="button"
                      className="btn btn-outline"
                      disabled={
                        mutation.isPending || !(notes[item.id] ?? "").trim()
                      }
                      onClick={() =>
                        mutation.mutate({
                          action: "review",
                          item,
                          approve,
                          note: notes[item.id] ?? "",
                        })
                      }
                    >
                      {approve
                        ? "Approve reviewed resource"
                        : "Request revisions"}
                    </button>
                  ))}
                </div>
              </div>
            )}
            {(item.can_publish || item.can_withdraw) && (
              <button
                type="button"
                className="btn btn-outline"
                disabled={mutation.isPending}
                onClick={() =>
                  mutation.mutate({
                    action: "publish",
                    item,
                    publish: item.can_publish,
                  })
                }
              >
                {item.can_publish
                  ? "Publish reviewed resource"
                  : "Withdraw resource"}
              </button>
            )}
          </article>
        ))}
    </section>
  );
}
