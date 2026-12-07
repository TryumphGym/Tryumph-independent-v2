import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useRef, useState } from "react";
import { supabase } from "@/integrations/supabase/client";
import { useUserId } from "@/lib/community";
import { DiscoveryFilters } from "./DiscoveryFilters";

const focusColumns =
  "discovery_tags,intensity,modification_notes,review_status,registration_required";
type WorkoutFocus = {
  discovery_tags: string[];
  intensity: string;
  modification_notes: string;
  review_status: string;
  registration_required: boolean;
};

export function WorkoutFocusEditor({ id,onSaved }: { id: string;onSaved?:()=>void }) {
  const me = useUserId();
  const [open, setOpen] = useState(false);
  const query = useQuery({
    queryKey: ["workout-focus-editor", me, id],
    enabled: open && !!me,
    gcTime: 0,
    retry: false,
    queryFn: async ({ signal }) => {
      const result = await supabase
        .from("trainer_videos")
        .select(focusColumns)
        .eq("id", id)
        .eq("user_id", me!)
        .abortSignal(signal)
        .single();
      if (result.error) throw result.error;
      return result.data;
    },
  });

  return (
    <details
      className="basis-full text-sm font-normal"
      onToggle={(event) => setOpen(event.currentTarget.open)}
    >
      <summary className="cursor-pointer text-primary">
        Edit workout focus and modifications
      </summary>
      {open && me && query.isPending && (
        <p role="status">Loading workout details…</p>
      )}
      {open && query.isError && (
        <button
          type="button"
          className="btn btn-outline"
          onClick={() => void query.refetch()}
        >
          Retry loading workout details
        </button>
      )}
      {open && me && query.isSuccess && (
        <WorkoutFocusFields
          key={`${me}:${id}`}
          id={id}
          owner={me}
          initial={query.data}
          onSaved={onSaved}
          reload={async () => {
            const latest = await query.refetch();
            if (latest.isError || !latest.data)
              throw new Error("Workout details unavailable");
            return latest.data;
          }}
        />
      )}
    </details>
  );
}

function sameTags(a: string[], b: string[]) {
  return a.length === b.length && a.every((tag) => b.includes(tag));
}

function WorkoutFocusFields({
  id,
  owner,
  initial,
  reload,
  onSaved,
}: {
  id: string;
  owner: string;
  initial: WorkoutFocus;
  reload: () => Promise<WorkoutFocus>;
  onSaved: (()=>void)|undefined;
}) {
  const client = useQueryClient();
  const [baseline, setBaseline] = useState(initial);
  const [tags, setTags] = useState(initial.discovery_tags);
  const [intensity, setIntensity] = useState(initial.intensity);
  const [notes, setNotes] = useState(initial.modification_notes);
  const [registration,setRegistration]=useState(initial.registration_required);
  const updating=useRef(false);
  const [status, setStatus] = useState("");
  const [busy, setBusy] = useState(false);
  const [conflict, setConflict] = useState(false);
  const dirty =
    notes.trim() !== baseline.modification_notes.trim() ||
    intensity !== baseline.intensity ||
    registration !== baseline.registration_required ||
    !sameTags(tags, baseline.discovery_tags);

  function loadFields(row: WorkoutFocus) {
    setBaseline(row);
    setTags(row.discovery_tags);
    setIntensity(row.intensity);
    setNotes(row.modification_notes);
    setRegistration(row.registration_required);
  }

  async function save() {
    if (!dirty || updating.current || conflict) return;
    updating.current=true;
    setBusy(true);
    setStatus("");
    try {
      const result = await supabase
        .from("trainer_videos")
        .update({
          discovery_tags: tags,
          intensity,
          modification_notes: notes.trim(),
          registration_required: registration,
        })
        .eq("id", id)
        .eq("user_id", owner)
        .eq("modification_notes", baseline.modification_notes)
        .eq("intensity", baseline.intensity)
        .eq("registration_required",baseline.registration_required)
        .contains("discovery_tags", baseline.discovery_tags)
        .containedBy("discovery_tags", baseline.discovery_tags)
        .select(focusColumns)
        .maybeSingle();
      if (result.error) throw result.error;
      if (!result.data) {
        setConflict(true);
        setStatus(
          "The workout changed or access was withdrawn. Reload its details before saving.",
        );
        return;
      }
      loadFields(result.data);
      client.setQueryData(["workout-focus-editor", owner, id], result.data);
      setStatus(
        result.data.review_status === "pending"
          ? "Workout updates saved and pending review."
          : "Workout updates saved.",
      );
      onSaved?.();
    } catch (error) {
      setStatus(
        error &&
          typeof error === "object" &&
          "message" in error &&
          typeof error.message === "string"
          ? error.message
          : "Could not save workout updates.",
      );
    } finally {
      updating.current=false;
      setBusy(false);
    }
  }

  return (
    <form
      onSubmit={(event) => {
        event.preventDefault();
        void save();
      }}
    >
      <p className="my-2 text-xs">
        Changes to a public workout return it to review. For immutable program
        media, upload a new version.
      </p>
      <fieldset className="space-y-2" disabled={busy || conflict}>
        <DiscoveryFilters value={tags} onChange={setTags} editor />
        <label className="block">
          Intensity
          <select
            className="field"
            value={intensity}
            onChange={(event) => setIntensity(event.target.value)}
          >
            <option value="">Not assessed</option>
            {["gentle", "moderate", "challenging"].map((label) => (
              <option key={label}>{label}</option>
            ))}
          </select>
        </label>
        <label className="block">
          Modifications and experience guidance
          <textarea
            className="field"
            value={notes}
            maxLength={2000}
            onChange={(event) => setNotes(event.target.value)}
          />
        </label>
        <label className="flex items-start gap-2"><input type="checkbox" checked={registration} onChange={e=>setRegistration(e.currentTarget.checked)}/>Require a free Tryumph account to play this workout when publicly released</label>
        <p className="text-xs">No payment or subscription is required. Existing signed links remain valid until expiration.</p>
        <button type="submit" className="btn btn-outline" disabled={!dirty}>
          Save workout labels
        </button>
      </fieldset>
      {conflict && (
        <button
          type="button"
          className="btn btn-outline"
          disabled={busy}
          onClick={async () => {
            setBusy(true);
            try {
              loadFields(await reload());
              setStatus("Loaded the latest workout details.");
              setConflict(false);
            } catch {
              setStatus("Could not reload the workout details.");
            } finally {
              setBusy(false);
            }
          }}
        >
          Reload workout details
        </button>
      )}
      {status && <p role="status">{status}</p>}
    </form>
  );
}
