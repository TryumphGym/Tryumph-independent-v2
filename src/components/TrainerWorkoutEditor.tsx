import { WorkoutThumbnailEditor } from "./WorkoutThumbnailEditor";
import { PrivateVideoPreview } from "./PrivateVideoPreview";
import { useEffect, useRef, useState } from "react";
import { useUserId } from "@/lib/community";
import { supabase } from "@/integrations/supabase/client";
import { parseBreaks, validateBreaks } from "@/lib/adBreaks";
import {
  CATEGORIES,
  LEVELS,
  EQUIPMENT,
  FRIENDLY,
  encodeEquipment,
  gearOf,
  friendlyOf,
} from "@/lib/data";
import { FITNESS_GOALS, goalsOf } from "@/lib/fitness-goals";
import { MultiDropdown } from "./WorkoutFilters";
import { toast } from "sonner";
import type { Tables } from "@/integrations/supabase/types";
export function TrainerWorkoutEditor({ id, onSaved }: { id: string; onSaved?: () => void }) {
  const owner = useUserId();
  return owner ? <WorkoutEditorForAccount key={`${owner}:${id}`} owner={owner} id={id} onSaved={onSaved}/> : null;
}
function WorkoutEditorForAccount({ id, owner, onSaved }: { id: string; owner: string; onSaved: (() => void) | undefined }) {
  const [video, setVideo] = useState<Tables<"trainer_videos"> | null>(null),
    [timestamps, setTimestamps] = useState(""),
    [busy, setBusy] = useState(false);
  const [required, setRequired] = useState<string[]>([]),
    [optional, setOptional] = useState<string[]>([]),
    [tags, setTags] = useState<string[]>([]),
    [goals, setGoals] = useState<string[]>([]);
  const locked = useRef(false);
  const original = useRef<Tables<"trainer_videos"> | null>(null);
  const [status,setStatus]=useState("");
  const [showThumbnail, setShowThumbnail] = useState(false);
  const opening=useRef(false);
  const active=useRef(true);
  useEffect(()=>{active.current=true;return()=>{active.current=false;};},[]);
  const open = async () => {
    if(opening.current||locked.current)return;
    opening.current=true;setBusy(true);setStatus("Loading workout details…");
    try {
    const auth = await supabase.auth.getUser();
    if(!active.current)return;
    if (auth.error || auth.data.user?.id !== owner) return void setStatus("Sign in again to edit this workout.");
    const result = await supabase
      .from("trainer_videos")
      .select("*")
      .eq("id", id)
      .eq("user_id", owner)
      .single();
    if(!active.current)return;
    if (result.error || !result.data) return void setStatus("Unable to load workout.");
    setStatus("");
    setRequired(
      result.data.required_equipment ?? gearOf(result.data.equipment),
    );
    setOptional(result.data.optional_equipment ?? []);
    setTags(friendlyOf(result.data));
    setGoals(goalsOf(result.data));
    original.current=result.data;
    setVideo(result.data);
    setTimestamps(
      result.data.breaks
        .map((n) => `${Math.floor(n / 60)}:${String(n % 60).padStart(2, "0")}`)
        .join(", "),
    );
    }catch{if(active.current)setStatus("Unable to load workout.");}
    finally{opening.current=false;if(active.current)setBusy(false);}
  };
  const save = async () => {
    if (!video || !original.current || locked.current || opening.current) return;
    const previous=original.current;
    if (!video.title.trim() || !Number.isInteger(video.minutes) || video.minutes<1 || video.minutes>300) return void setStatus("Enter a title and a whole duration from 1 to 300 minutes.");
    const breaks = parseBreaks(timestamps);
    const error = validateBreaks(breaks, video.minutes);
    if (error) return void toast.error(error);
    if (
      video.spotify_url &&
      !/^https:\/\/open\.spotify\.com\/playlist\/[A-Za-z0-9]+(?:\?.*)?$/.test(
        video.spotify_url,
      )
    )
      return void toast.error("Use a Spotify playlist link");
    locked.current=true;
    setBusy(true);
    setStatus("");
    try {
    const auth=await supabase.auth.getUser();
    if(!active.current)return;
    if(auth.error||auth.data.user?.id!==owner)throw new Error("Sign in again to edit this workout.");
    let query = supabase
      .from("trainer_videos")
      .update({
        title: video.title.trim(),
        description: video.description,
        minutes: video.minutes,
        category: video.category,
        level: video.level,
        equipment: encodeEquipment(required, tags, goals),
        required_equipment: required,
        optional_equipment: optional,
        pregnancy_safe: video.pregnancy_safe,
        spotify_url: video.spotify_url,
        registration_required: video.registration_required,
        breaks,
      })
      .eq("id", id)
      .eq("user_id",owner)
      .eq("title", previous.title)
      .eq("description",previous.description)
      .eq("minutes",previous.minutes)
      .eq("category",previous.category)
      .eq("level",previous.level)
      .eq("equipment",previous.equipment)
      .eq("pregnancy_safe",previous.pregnancy_safe)
      .eq("registration_required",previous.registration_required)
      .eq("review_status",previous.review_status)
      .contains("breaks",previous.breaks).containedBy("breaks",previous.breaks);
    query=previous.spotify_url===null?query.is("spotify_url",null):query.eq("spotify_url",previous.spotify_url);
    query=previous.required_equipment===null?query.is("required_equipment",null):query.contains("required_equipment",previous.required_equipment).containedBy("required_equipment",previous.required_equipment);
    query=previous.optional_equipment===null?query.is("optional_equipment",null):query.contains("optional_equipment",previous.optional_equipment).containedBy("optional_equipment",previous.optional_equipment);
    const result=await query.select("id,review_status");
    if(!active.current)return;
    if (result.error || !result.data?.length) throw new Error("Workout changed or could not be saved. Reopen it before retrying.");
    setStatus(result.data[0]?.review_status==="pending"?"Changes saved and pending independent review.":"Workout changes saved.");
    setVideo(null);
    onSaved?.();
    } catch(e) { if(active.current)setStatus(e instanceof Error?e.message:"Could not save workout."); }
    finally {locked.current=false;if(active.current)setBusy(false);}
  };
  return (
    <div>
      <PrivateVideoPreview id={id} />
      <button type="button" className="btn btn-ghost" aria-expanded={showThumbnail}
        onClick={() => setShowThumbnail((value) => !value)}>Manage workout thumbnail</button>
      {showThumbnail && <WorkoutThumbnailEditor owner={owner} id={id} />}
      <button type="button" className="btn btn-ghost" disabled={busy} onClick={() => void open()}>
        Edit workout
      </button>
      {status&&<p role="status">{status}</p>}
      {video && (
        <fieldset disabled={busy} className="space-y-2 rounded border p-3">
          <label className="block text-sm">
            Title
            <input
              className="field"
              value={video.title}
              maxLength={160}
              onChange={(e) => setVideo({ ...video, title: e.target.value })}
            />
          </label>
          <label className="block text-sm">
            Description
            <textarea
              className="field"
              value={video.description}
              maxLength={4000}
              onChange={(e) =>
                setVideo({ ...video, description: e.target.value })
              }
            />
          </label>
          <label className="block text-sm">
            Duration (minutes)
            <input
              type="number"
              min={1}
              max={300}
              className="field"
              value={video.minutes}
              onChange={(e) =>
                setVideo({ ...video, minutes: Number(e.target.value) })
              }
            />
          </label>
          <label className="block text-sm">
            Style
            <select
              className="field"
              value={video.category}
              onChange={(e) => setVideo({ ...video, category: e.target.value })}
            >
              {CATEGORIES.map((c) => (
                <option key={c}>{c}</option>
              ))}
            </select>
          </label>
          <label className="block text-sm">
            Level
            <select
              className="field"
              value={video.level}
              onChange={(e) => setVideo({ ...video, level: e.target.value })}
            >
              {LEVELS.map((c) => (
                <option key={c}>{c}</option>
              ))}
            </select>
          </label>
          <MultiDropdown
            label="Required equipment"
            values={required}
            options={EQUIPMENT.filter((x) => x !== "No equipment")}
            emptyLabel="No equipment required"
            onChange={(values) => {
              setRequired(values);
              setOptional((old) => old.filter((x) => !values.includes(x)));
            }}
          />
          <MultiDropdown
            label="Optional equipment"
            values={optional}
            options={EQUIPMENT.filter((x) => x !== "No equipment")}
            emptyLabel="None"
            onChange={(values) => {
              setOptional(values);
              setRequired((old) => old.filter((x) => !values.includes(x)));
            }}
          />
          <MultiDropdown
            label="Training focus and modifications"
            values={tags}
            options={FRIENDLY}
            emptyLabel="No tags"
            onChange={setTags}
          />
          <MultiDropdown
            label="Fitness goals"
            values={goals}
            options={FITNESS_GOALS}
            emptyLabel="Choose goals"
            onChange={setGoals}
          />
          <label className="flex gap-2 text-sm">
            <input
              type="checkbox"
              checked={video.pregnancy_safe}
              onChange={(e) =>
                setVideo({ ...video, pregnancy_safe: e.target.checked })
              }
            />
            Include in trainer-labeled prenatal results
          </label>
          <label className="block text-sm">
            Spotify playlist
            <input
              type="url"
              className="field"
              value={video.spotify_url ?? ""}
              onChange={(e) =>
                setVideo({ ...video, spotify_url: e.target.value || null })
              }
            />
          </label>
          <label className="block text-sm">
            Water breaks (minutes:seconds)
            <input
              className="field"
              value={timestamps}
              onChange={(e) => setTimestamps(e.target.value)}
            />
          </label>
          <label className="flex items-start gap-2 text-sm">
            <input type="checkbox" checked={video.registration_required ?? false} onChange={e=>setVideo({...video,registration_required:e.currentTarget.checked})} />
            Require a free Tryumph account to play this workout when publicly released
          </label>
          <p className="text-xs text-muted-foreground">This does not create a fee or subscription. Existing signed playback links remain valid until they expire.</p>
          <p className="text-xs text-muted-foreground">
            Editing a published workout sends it back for approval.
          </p>
          <button
            type="button"
            className="btn btn-primary"
            disabled={busy || !video.title.trim()}
            onClick={() => void save()}
          >
            Submit changes
          </button>
          <button type="button" className="btn btn-ghost" onClick={() => setVideo(null)}>
            Cancel
          </button>
        </fieldset>
      )}
    </div>
  );
}
