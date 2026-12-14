import { MemberWorkoutPlaybackProgress } from "./MemberWorkoutPlaybackProgress";
import { WorkoutComments } from "./WorkoutComments";
import { supabase } from "@/integrations/supabase/client";
import { WorkoutFeedback } from "./WorkoutFeedback";
import {
  useCallback,
  useEffect,
  useLayoutEffect,
  useId,
  useRef,
  useState,
  type RefObject,
} from "react";
import { useServerFn } from "@tanstack/react-start";
import { Droplets, X } from "lucide-react";
import { nextWaterBreak, eligibleWaterBreakCount } from "@/lib/adBreaks";
import { getVideoUrl } from "@/lib/videos.functions";
import { WaterBreakSponsor } from "./WaterBreakSponsor";
type OnDemandPlayerProps = {
  video: {
    id: string;
    title: string;
    minutes: number;
    breaks: number[];
    break_seconds: number;
    modification_notes?: string | null;
    intensity?: string | null;
    category?: string | null;
    level?: string | null;
    required_equipment?: string[] | null;
    optional_equipment?: string[] | null;
  };
  initialUrl?: string;
  memberOwner?: string | undefined;
  fromPublicWorkoutSearch?: boolean;
  synchronization?: {
    elapsed: number;
    paused: boolean;
    onPlay: () => void;
    onPause: () => void;
  };
  onClose: () => void;
};

// Only expose tracks the actual native media element provides. Never infer
// caption availability or fetch unapproved external caption URLs.
function NativeWorkoutCaptions({media,ready,disabled}:{media:RefObject<HTMLVideoElement|null>;ready:boolean;disabled:boolean}) {
  const [options,setOptions]=useState<{index:number;label:string}[]>([]);
  const [selected,setSelected]=useState("");
  useEffect(()=>{
    const tracks=media.current?.textTracks;
    if(!ready||!tracks)return;
    const refresh=()=>{
      const available=Array.from(tracks).flatMap((track,index)=>
        track.kind==="captions"||track.kind==="subtitles"
          ?[{index,label:track.label||track.language||`Track ${index+1}`}]
          :[]);
      setOptions(available);
      const shown=available.find(({index})=>tracks[index]?.mode==="showing");
      setSelected(shown?String(shown.index):"");
    };
    refresh();
    for(const event of ["addtrack","removetrack","change"])tracks.addEventListener?.(event,refresh);
    return()=>{for(const event of ["addtrack","removetrack","change"])tracks.removeEventListener?.(event,refresh);};
  },[media,ready]);
  if(!ready||options.length===0)return null;
  return <label className="flex items-center gap-2 text-sm">Workout captions
    <select className="field" value={selected} disabled={disabled} onChange={event=>{
      const value=event.currentTarget.value;
      const tracks=media.current?.textTracks;
      if(disabled||!tracks)return;
      if(value!==""&&!options.some(option=>String(option.index)===value))return;
      for(const [index,track] of Array.from(tracks).entries()){
        if(track.kind==="captions"||track.kind==="subtitles")track.mode=String(index)===value?"showing":"disabled";
      }
      setSelected(value);
    }}>
      <option value="">Off</option>
      {options.map(option=><option key={option.index} value={option.index}>{option.label}</option>)}
    </select>
  </label>;
}

export function OnDemandPlayer(props: OnDemandPlayerProps) {
  return <WorkoutPlayback key={`${props.memberOwner ?? "guest"}:${props.video.id}`} {...props} />;
}

function WorkoutPlayback({
  video,
  onClose,
  initialUrl,
  memberOwner,
  fromPublicWorkoutSearch,
  synchronization,
}: OnDemandPlayerProps) {
  const titleId = useId();
  const surface=useRef<HTMLDivElement>(null);
  const [fullscreen,setFullscreen]=useState(false);
  const [fullscreenFailed,setFullscreenFailed]=useState(false);
  useEffect(()=>{
    const element=surface.current;
    const change=()=>setFullscreen(!!element&&document.fullscreenElement===element);
    document.addEventListener("fullscreenchange",change);
    return()=>{document.removeEventListener("fullscreenchange",change);if(element&&document.fullscreenElement===element&&document.exitFullscreen)void document.exitFullscreen().catch(()=>{});};
  },[]);
  async function toggleFullscreen(){
    setFullscreenFailed(false);
    try{
      if(surface.current&&document.fullscreenElement===surface.current)await document.exitFullscreen();
      else if(surface.current?.requestFullscreen)await surface.current.requestFullscreen();
      else setFullscreenFailed(true);
    }catch{setFullscreenFailed(true);}
  }
  const synchronizationRef = useRef(synchronization);
  synchronizationRef.current = synchronization;
  const [url, setUrl] = useState<string | null>(null);
  const [mediaReady,setMediaReady] = useState(false);
  const [loadFailed, setLoadFailed] = useState(false);
  const [requiresRegistration,setRequiresRegistration] = useState(false);
  const [loadAttempt, setLoadAttempt] = useState(0);
  const [ad, setAd] = useState(0);
  const [activeBreak, setActiveBreak] = useState<number | null>(null);
  const [soon, setSoon] = useState(false);
  const [done, setDone] = useState<Set<number>>(new Set());
  const [playbackId] = useState(() => {
    const key = `tryumph-playback:${video.id}`;
    const saved = sessionStorage.getItem(key);
    if (saved) return saved;
    const id = crypto.randomUUID();
    sessionStorage.setItem(key, id);
    return id;
  });
  const ref = useRef<HTMLVideoElement>(null);
  const previous = useRef(0);
  const watched = useRef(0);
  const [feedbackEligible, setFeedbackEligible] = useState(false);
  const frameRef = useRef<HTMLIFrameElement>(null);
  const sign = useServerFn(getVideoUrl);
  const bunny =
    !!url && /https:\/\/(?:iframe|player)\.mediadelivery\.net\//.test(url);
  const command = useCallback(
    (method: string) =>
      frameRef.current?.contentWindow?.postMessage(
        {
          context: "player.js",
          version: "0.0.11",
          method,
        },
        new URL(url ?? "https://player.mediadelivery.net").origin,
      ),
    [url],
  );
  const seekPlayback = (seconds: number) => {
    if (!mediaReady || ad > 0 || synchronization || !Number.isFinite(seconds)) return;
    const position = Math.max(0,Math.min(seconds,Math.max(0,video.minutes*60-1)));
    previous.current = position;
    setSoon(false);
    setDone(old=>new Set([...old,...(video.breaks??[]).filter(marker=>marker<=position)]));
    if (bunny && url) frameRef.current?.contentWindow?.postMessage({context:"player.js",version:"0.0.11",method:"setCurrentTime",value:position},new URL(url).origin);
    else if (ref.current) ref.current.currentTime = position;
  };
  const [controlError,setControlError]=useState("");
  function playbackControl(method:"play"|"pause"){
    if(!mediaReady||ad>0||synchronization)return;
    setControlError("");
    if(bunny)command(method);
    else if(method==="pause")ref.current?.pause();
    else void ref.current?.play().catch(()=>setControlError("Playback could not start. Try the player’s own controls."));
  }
  const resume = () => {
    setAd(0);
    setActiveBreak(null);
    if (bunny) command("play");
    else void ref.current?.play().catch(() => {});
  };
  const playback = useRef({
    videoId: video.id,
    started: false,
    id: "",
    lastCheckpoint: 0,
  });
  const recordStart = useRef(() => {});
  recordStart.current = () => {
    const metric = playback.current;
    if (metric.started) return;
    metric.started = true;
    void supabase.rpc("start_creator_playback", { p_video: video.id }).then(
      ({ data, error }) => {
        if (!error && data && playback.current === metric) {
          metric.id = data;
          if (memberOwner && fromPublicWorkoutSearch && !synchronizationRef.current) {
            void supabase.rpc("record_public_workout_search_start", { p_playback: data })
              .then(() => undefined, () => undefined);
          }
        }
      },
      () => {},
    );
  };
  useEffect(() => {
    playback.current = {
      videoId: video.id,
      started: false,
      id: "",
      lastCheckpoint: 0,
    };
  }, [video.id]);
  const progress = useCallback(
    (seconds: number) => {
      if (ad > 0 || !Number.isFinite(seconds)) return;
      if (seconds > 0) recordStart.current();
      const last = previous.current;
      previous.current = seconds;
      const delta = seconds - last;
      if (delta > 0 && delta <= 3) {
        watched.current += delta;
        const metric = playback.current;
        const checkpoint = Math.floor(
          Math.min(watched.current, video.minutes * 60, 18000),
        );
        if (
          metric.videoId === video.id &&
          metric.id &&
          checkpoint >= metric.lastCheckpoint + 15
        ) {
          metric.lastCheckpoint = checkpoint;
          void supabase
            .rpc("report_creator_playback", {
              p_id: metric.id,
              p_seconds: checkpoint,
            })
            .then(
              () => {},
              () => {},
            );
        }
        if (watched.current >= video.minutes * 60 * 0.7)
          setFeedbackEligible(true);
      }
      if (seconds - last > 3) {
        setDone(
          (old) =>
            new Set([
              ...old,
              ...(video.breaks ?? []).filter((b) => b <= seconds + 2),
            ]),
        );
        return;
      }
      const hit = nextWaterBreak(
        video.breaks ?? [],
        done,
        last,
        seconds,
        video.minutes,
      );
      if (hit !== null) {
        if (bunny) command("pause");
        else ref.current?.pause();
        setDone((old) => new Set([...old, hit]));
        setActiveBreak(hit);
        setAd(
          [15, 30].includes(video.break_seconds) ? video.break_seconds : 15,
        );
        setSoon(false);
        return;
      }
      setSoon(
        eligibleWaterBreakCount(video.breaks, video.minutes) > 0 && (video.breaks ?? []).some(
          (b) => !done.has(b) && b - seconds > 0 && b - seconds <= 5,
        ),
      );
    },
    [
      ad,
      done,
      video.breaks,
      video.id,
      video.minutes,
      video.break_seconds,
      bunny,
      command,
    ],
  );
  useEffect(() => {
    let current = true;
    setDone(new Set());
    previous.current = 0;
    watched.current = 0;
    setFeedbackEligible(false);
    setAd(0);
    setActiveBreak(null);
    setSoon(false);
    setUrl(null);
    setMediaReady(false);
    setLoadFailed(false);
    setRequiresRegistration(false);
    (initialUrl
      ? Promise.resolve(initialUrl)
      : sign({ data: { id: video.id } })
    )
      .then((nextUrl) => {
        if (current) setUrl(nextUrl);
      })
      .catch((error: unknown) => {
        if (current) {
          setLoadFailed(true);
          setRequiresRegistration(error instanceof Error && error.message.includes("Free account registration required"));
        }
      });
    return () => {
      current = false;
    };
  }, [video.id, initialUrl, sign, loadAttempt]);
  useLayoutEffect(() => {
    if (!bunny) return;
    const frame = frameRef.current;
    const origin = new URL(url!).origin;
    const receive = (event: MessageEvent) => {
      if (event.origin !== origin || event.source !== frame?.contentWindow)
        return;
      const msg =
        typeof event.data === "string"
          ? (() => {
              try {
                return JSON.parse(event.data);
              } catch {
                return null;
              }
            })()
          : event.data;
      if (msg?.context !== "player.js") return;
      if (msg.event === "ready") setMediaReady(true);
      if (msg.event === "play") synchronizationRef.current?.onPlay();
      if (msg.event === "pause") synchronizationRef.current?.onPause();
      if (msg.event === "ready" && synchronizationRef.current) {
        const sync = synchronizationRef.current;
        frame?.contentWindow?.postMessage(
          {
            context: "player.js",
            version: "0.0.11",
            method: "setCurrentTime",
            value: Math.min(sync.elapsed, Math.max(0, video.minutes * 60 - 1)),
          },
          origin,
        );
        frame?.contentWindow?.postMessage(
          {
            context: "player.js",
            version: "0.0.11",
            method: sync.paused ? "pause" : "play",
          },
          origin,
        );
      }
      if (msg.event === "ready")
        frame?.contentWindow?.postMessage(
          {
            context: "player.js",
            version: "0.0.11",
            method: "addEventListener",
            value: "timeupdate",
          },
          origin,
        );
      if (msg.event === "timeupdate" && typeof msg.value?.seconds === "number")
        progress(msg.value.seconds);
    };
    window.addEventListener("message", receive);
    // The player.js protocol works on both the modern and legacy Bunny players.
    const register = () => {
      if (synchronizationRef.current)
        for (const event of ["play", "pause"])
          frame?.contentWindow?.postMessage(
            {
              context: "player.js",
              version: "0.0.11",
              method: "addEventListener",
              value: event,
            },
            origin,
          );
      frame?.contentWindow?.postMessage(
        {
          context: "player.js",
          version: "0.0.11",
          method: "addEventListener",
          value: "timeupdate",
        },
        origin,
      );
    };
    frame?.addEventListener("load", register);
    register();
    return () => {
      window.removeEventListener("message", receive);
      frame?.removeEventListener("load", register);
    };
  }, [url, bunny, progress, video.minutes]);
  const synchronizationPaused = synchronization?.paused;
  useEffect(() => {
    const synchronization = synchronizationRef.current;
    if (synchronization && url) {
      if (bunny) command(synchronization.paused ? "pause" : "play");
      else if (synchronization.paused) ref.current?.pause();
      else void ref.current?.play().catch(() => {});
    }
  }, [synchronizationPaused, url, bunny, command]);
  useEffect(() => {
    if (ad <= 0) return;
    const timeout = setTimeout(
      () =>
        setAd((a) => {
          if (a === 1) {
            if (bunny) command("play");
            else void ref.current?.play().catch(() => {});
            setActiveBreak(null);
          }
          return Math.max(0, a - 1);
        }),
      1000,
    );
    return () => clearTimeout(timeout);
  }, [ad, bunny, url, command]);
  return (
    <section className="card mb-6 overflow-hidden" aria-labelledby={titleId}>
      <div ref={surface} className={`relative bg-secondary ${fullscreen?"flex h-full w-full items-center justify-center bg-black":""}`}>
        {bunny ? (
          <iframe
            ref={frameRef}
            src={url!}
            title={video.title}
            allow="autoplay; encrypted-media; picture-in-picture; fullscreen"
            allowFullScreen
            inert={ad > 0}
            className={`aspect-video w-full ${fullscreen?"max-h-screen object-contain":""}`}
          />
        ) : url ? (
          <video
            ref={ref}
            src={url}
            controls={ad === 0}
            inert={ad > 0}
            aria-label={video.title}
            playsInline
            autoPlay
            onLoadedMetadata={() => setMediaReady(true)}
            onError={() => {
              setMediaReady(false);
              setUrl(null);
              setLoadFailed(true);
            }}
            onPlay={() => synchronizationRef.current?.onPlay()}
            onPause={() => synchronizationRef.current?.onPause()}
            onTimeUpdate={(e) => progress(e.currentTarget.currentTime)}
            className={`aspect-video w-full ${fullscreen?"max-h-screen object-contain":""}`}
          />
        ) : loadFailed ? (
          <div className="grid aspect-video place-content-center gap-3 p-4 text-center">
            <p role="alert">{requiresRegistration ? "This trainer requires a free Tryumph account to play this workout." : "Unable to open this workout."}</p>
            {requiresRegistration && <a className="btn btn-outline" href="/account">Sign in or create a free account</a>}
            <button
              type="button"
              className="btn btn-ghost"
              onClick={() => setLoadAttempt((attempt) => attempt + 1)}
            >
              Retry playback
            </button>
          </div>
        ) : (
          <div
            role="status"
            className="grid aspect-video place-items-center text-muted-foreground"
          >
            Loading…
          </div>
        )}
        {ad > 0 && (
          <div className="absolute inset-0 grid place-items-center bg-background/95 text-center">
            <div>
              <Droplets className="mx-auto h-10 w-10 text-primary" />
              <p role="status" className="mt-3 font-display text-2xl font-bold">
                Water break 💧
              </p>
              <p className="text-muted-foreground">
                Grab some water — resuming in {ad}s
              </p>
              {activeBreak !== null && (
                <WaterBreakSponsor
                  videoId={video.id}
                  second={activeBreak}
                  playbackId={playbackId}
                />
              )}
              <button className="btn btn-ghost mt-3" onClick={resume}>
                Resume now
              </button>
            </div>
          </div>
        )}
        {soon && ad === 0 && (
          <div className="absolute left-3 top-3 rounded-full bg-primary px-3 py-1 text-sm font-semibold text-primary-foreground">
            💧 Water break soon
          </div>
        )}
        {url&&<button type="button" className="btn btn-outline absolute top-3 left-1/2 -translate-x-1/2 bg-background" onClick={()=>void toggleFullscreen()} aria-pressed={fullscreen}>{fullscreen?"Exit fullscreen":"Fullscreen workout"}</button>}
        {fullscreenFailed&&<p role="status" className="absolute top-16 left-3 right-3 rounded bg-background p-2 text-sm">Fullscreen is unavailable in this browser. Use the player’s own fullscreen control if supported.</p>}
        <button
          type="button"
          onClick={onClose}
          className="btn btn-ghost absolute right-3 top-3"
          aria-label="Close workout player"
        >
          <X className="h-4 w-4" />
        </button>
      </div>
      <h2 id={titleId} className="p-4 font-semibold">{video.title}</h2>
      {url&&!synchronization&&<div role="group" aria-label="Workout playback controls" className="flex flex-wrap gap-2 px-4 pb-3"><button type="button" className="btn btn-outline" disabled={!mediaReady||ad>0} onClick={()=>playbackControl("play")}>Play workout</button><button type="button" className="btn btn-outline" disabled={!mediaReady||ad>0} onClick={()=>playbackControl("pause")}>Pause workout</button>{!bunny&&<NativeWorkoutCaptions key={url} media={ref} ready={mediaReady} disabled={ad>0}/>}<p className="basis-full text-xs text-muted-foreground">{bunny?"Use the embedded player’s captions control when available.":"Use the native player’s captions control when available."} Caption availability depends on the uploaded media.</p>{controlError&&<p role="status">{controlError}</p>}</div>}
      {eligibleWaterBreakCount(video.breaks, video.minutes) === 0 && <p className="px-4 text-sm text-muted-foreground">Ad-free workout</p>}
      <div className="space-y-2 px-4 pb-2 text-sm">
        <dl className="grid grid-cols-1 gap-2 sm:grid-cols-2">
          <div><dt className="font-medium">Duration</dt><dd>{video.minutes} minutes</dd></div>
          {video.category && <div><dt className="font-medium">Workout type</dt><dd>{video.category}</dd></div>}
          {video.level && <div><dt className="font-medium">Difficulty</dt><dd>{video.level}</dd></div>}
          {video.intensity && <div><dt className="font-medium">Intensity</dt><dd>{video.intensity}</dd></div>}
          {video.required_equipment && (
            <div><dt className="font-medium">Required equipment</dt>
              <dd className="break-words">{video.required_equipment.length ? video.required_equipment.join(", ") : "None listed"}</dd>
            </div>
          )}
          {video.optional_equipment && video.optional_equipment.length > 0 && (
            <div><dt className="font-medium">Optional equipment</dt>
              <dd className="break-words">{video.optional_equipment.join(", ")}</dd>
            </div>
          )}
        </dl>
        {video.modification_notes?.trim() && (
          <details>
            <summary className="cursor-pointer font-medium">Trainer’s workout modifications</summary>
            <p className="mt-2 whitespace-pre-wrap break-words">{video.modification_notes}</p>
          </details>
        )}
      </div>
      <p className="px-4 pt-3 text-xs text-muted-foreground">
        Trainer focus labels are not medical clearance. Pregnancy, postpartum
        recovery and individual health needs vary. Seek appropriate professional
        guidance and do not assume exercising while holding a baby is safe.
      </p>
      {memberOwner && !synchronization && <MemberWorkoutPlaybackProgress key={`${memberOwner}:${video.id}`} owner={memberOwner} videoId={video.id} duration={video.minutes*60} getPosition={()=>previous.current} seek={seekPlayback} ready={mediaReady && ad===0} />}
      <WorkoutFeedback videoId={video.id} eligible={feedbackEligible} />
      <WorkoutComments videoId={video.id} />
    </section>
  );
}
