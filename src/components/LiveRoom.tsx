import { Mic, MicOff, Video, VideoOff } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { toast } from "sonner";
import type {
  Room as LKRoom,
  RemoteTrack,
} from "livekit-client";
import { getLiveKitToken } from "@/lib/livekit.functions";
import { startClassRecording } from "@/lib/recordings.functions";
import { useStore } from "@/lib/store";
import { PrivatePaymentGate } from "./PrivatePaymentGate";
import { LiveMemberCameraControls } from "./LiveMemberCameraControls";
import { LiveClassChat } from "./LiveClassChat";
import { LiveWaterBreak } from "./LiveWaterBreak";
import { Avatar } from "@/components/Avatar";

// Real LiveKit video room. Loaded only on the client (dynamic import from the route).
type RoomProps = {
  roomId: string;
  title: string;
  hostName: string;
  onLeave: () => void;
  isHost?: boolean;
};
export default function LiveRoom(props: RoomProps) {
  const { s, profileStatus, retryProfile } = useStore();
  if (!s.accountId) {
    return <section className="card space-y-3 p-5" aria-label="Live room access">
      {profileStatus === "loading" ? <p role="status">Loading your account…</p>
        : profileStatus === "error" ? <>
          <p role="alert">Could not load your account.</p>
          <button type="button" className="btn btn-outline" onClick={retryProfile}>Retry account</button>
        </> : <a href="/account" className="btn btn-primary">Sign in to join the room</a>}
      <button type="button" className="btn btn-outline" onClick={props.onLeave}>Leave room</button>
    </section>;
  }
  return <ConnectedLiveRoom key={`${s.accountId}:${props.roomId}`} owner={s.accountId} {...props}/>;
}
function ConnectedLiveRoom({owner,roomId,title,hostName,onLeave}:RoomProps & {owner:string}) {
  const {s}=useStore();
  const [attempt,setAttempt]=useState(0);
  const [status, setStatus] = useState<"connecting" | "live" | "error">(
    "connecting",
  );
  const [reconnecting, setReconnecting] = useState(false);
  const [participants, setParticipants] = useState<{id:string;name:string}[]>([]);
  const [authorizedHost, setAuthorizedHost] = useState(false),
    [canPublish, setCanPublish] = useState(false);
  const [classroomChat, setClassroomChat] = useState(false);
  const [classroomCameras,setClassroomCameras]=useState(false);
  const galleryRef=useRef<HTMLDivElement>(null);
  const groupRoom=roomId.startsWith("live-");
  const [canSubscribe, setCanSubscribe] = useState(false);
  const [waterBreakConnection, setWaterBreakConnection] = useState(0);
  const connectionSequence = useRef(0);
  const [cam, setCam] = useState(false);
  const [mic, setMic] = useState(false);
  const roomRef = useRef<LKRoom | null>(null);
  const stageRef = useRef<HTMLDivElement>(null);
  const audioRef = useRef<HTMLDivElement>(null);
  const mediaLock=useRef(false);
  const [mediaBusy,setMediaBusy]=useState(false);
  const selfRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    let cancelled = false;
    let room: LKRoom | null = null;
    setReconnecting(false);
    setStatus("connecting");setParticipants([]);setAuthorizedHost(false);setCanPublish(false);setCam(false);setMic(false);setMediaBusy(false);mediaLock.current=false;
    setClassroomChat(false);setClassroomCameras(false);
    setCanSubscribe(false);
    setWaterBreakConnection(0);
    const attached=new Map<RemoteTrack,HTMLMediaElement>();
    const clearTracks=()=>{for(const [track,element] of attached){track.detach(element);element.remove();}attached.clear();};
    (async () => {
      try {
        const {
          token,
          url,
          isHost: serverHost,
          isPrivate,
          waiting,
          classroomChat: chatGrant,
          classroomCameras: camerasGrant,
          hostIdentity,
        } = await getLiveKitToken({ data: { owner, room: roomId, name: s.name } });
        if (cancelled) return;
        setAuthorizedHost(serverHost);
        setCanPublish(!waiting && (serverHost || isPrivate));
        setClassroomChat(chatGrant);
        setClassroomCameras(camerasGrant===true);
        const { Room, RoomEvent } = await import("livekit-client");
        if(cancelled)return;
        room = new Room();
        roomRef.current = room;

        const refreshNames = () => {
          if (!room||cancelled) return;
          setParticipants(
            [...room.remoteParticipants.values()].map(
              p => ({id:p.identity,name:p.name||p.identity}),
            ),
          );
        };
        const refreshPermissions = () => {
          if(cancelled||roomRef.current!==room)return;
          const permitted=room?.localParticipant.permissions?.canPublish===true&&(serverHost||isPrivate||camerasGrant===true);
          setCanPublish(permitted);
          if(!permitted){
            setCam(false);setMic(false);
            void Promise.resolve(room?.localParticipant.setCameraEnabled(false)).catch(()=>{});
            void Promise.resolve(room?.localParticipant.setMicrophoneEnabled(false)).catch(()=>{});
          }
          setCanSubscribe(
            room?.localParticipant.permissions?.canSubscribe === true,
          );
        };
        room.on(RoomEvent.ParticipantPermissionsChanged, refreshPermissions);
        const suspendWaterBreak = () => {
          if (cancelled || roomRef.current !== room) return;
          setReconnecting(true);
          setWaterBreakConnection(0);
        };
        room.on(RoomEvent.SignalReconnecting, suspendWaterBreak);
        room.on(RoomEvent.Reconnecting, suspendWaterBreak);
        room.on(RoomEvent.Reconnected, () => {
          if (cancelled || roomRef.current !== room) return;
          refreshPermissions();
          refreshNames();
          setReconnecting(false);
          setWaterBreakConnection(++connectionSequence.current);
        });
        room.on(RoomEvent.Disconnected, () => {
          if (!cancelled) {clearTracks();roomRef.current=null;selfRef.current?.replaceChildren();setCanSubscribe(false);setCanPublish(false);setCam(false);setMic(false);setParticipants([]);setReconnecting(false);setStatus("error");}
        });
        room.on(RoomEvent.ParticipantConnected, refreshNames);
        room.on(RoomEvent.ParticipantDisconnected, refreshNames);

        const attach = (track:RemoteTrack,participant?:{identity:string;name?:string}) => {
          if(cancelled||roomRef.current!==room||attached.has(track))return;
          const groupMember=!isPrivate&&!!hostIdentity&&participant?.identity!==hostIdentity;
          // Group participant video never replaces the instructor stage; member audio is never attached.
          if(groupMember&&(track.kind!=="video"||!camerasGrant||!participant))return;
          const container=track.kind==="video"?(groupMember?galleryRef.current:stageRef.current):track.kind==="audio"?audioRef.current:null;
          if(!container)return;
          const element=track.attach();
          if(track.kind==="video"){
            element.className=groupMember?"aspect-video w-full min-w-0 rounded border object-cover":"absolute inset-0 h-full w-full object-cover";
            if(groupMember)element.setAttribute("aria-label",(participant?.name||"Member")+" camera");
          }
          attached.set(track,element);
          container.appendChild(element);
        };
        room.on(RoomEvent.TrackSubscribed, (track,_publication,participant)=>attach(track,participant));
        room.on(RoomEvent.TrackUnsubscribed, track=>{
          const element=attached.get(track);
          if(element){track.detach(element);element.remove();attached.delete(track);}
        });

        room.on(RoomEvent.LocalTrackPublished, (pub) => {
          const t = pub.track;
          if (cancelled || roomRef.current!==room || !t || t.kind !== "video" || !selfRef.current) return;
          const el = t.attach();
          el.className = "h-full w-full object-cover -scale-x-100";
          selfRef.current.innerHTML = "";
          selfRef.current.appendChild(el);
        });
        room.on(RoomEvent.LocalTrackUnpublished, (pub) => {
          pub.track?.detach().forEach((el) => el.remove());
        });

        await room.connect(url, token);
        if (cancelled||roomRef.current!==room) {
          room.disconnect();
          return;
        }
        setStatus("live");
        setWaterBreakConnection(++connectionSequence.current);
        setCanSubscribe(
          room.localParticipant.permissions?.canSubscribe === true,
        );
        refreshNames();
        // Attach both audio and video already published before we joined.
        room.remoteParticipants.forEach((p) =>
          p.trackPublications.forEach(pub=>{if(pub.track)attach(pub.track,p);}),
        );
        if (serverHost && !waiting) {
          mediaLock.current=true;setMediaBusy(true);
          const match = /^live-([0-9a-f-]{36})$/i.exec(roomId);
          if (match)
            void startClassRecording({ data: { owner, sessionId: match[1] } }).catch(
              (error) => {
                if(!cancelled&&roomRef.current===room){console.warn("Class recording not started", error);
                toast.error("Recording unavailable; class can continue live.");}
              },
            );
          try {
            await room.localParticipant.setCameraEnabled(true);
            if(!cancelled&&roomRef.current===room)setCam(true);
          } catch {
            if(!cancelled&&roomRef.current===room)toast.error("Allow camera access to broadcast.");
          }
          if(cancelled||roomRef.current!==room)return;
          try {
            await room.localParticipant.setMicrophoneEnabled(true);
            if(!cancelled&&roomRef.current===room)setMic(true);
          } catch {
            if(!cancelled&&roomRef.current===room)toast.error("Allow microphone access to broadcast.");
          } finally {if(!cancelled&&roomRef.current===room){mediaLock.current=false;setMediaBusy(false);}}
        }
      } catch (err) {
        if (!cancelled) {
          clearTracks();roomRef.current=null;setCanPublish(false);setCanSubscribe(false);setStatus("error");
          if(room)void room.disconnect();
          toast.error(
            err instanceof Error
              ? err.message
              : "Could not connect to the live room.",
          );
        }
      }
    })();
    return () => {
      cancelled = true;
      clearTracks();
      if(selfRef.current)selfRef.current.replaceChildren();
      room?.disconnect();
      roomRef.current = null;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [roomId, owner, attempt]);

  const toggleCam = async () => {
    const room = roomRef.current;
    if (!room||status!=="live"||reconnecting||!canPublish||mediaLock.current) return;
    mediaLock.current=true;setMediaBusy(true);
    const next = !cam;
    try {
      await room.localParticipant.setCameraEnabled(next);
      if(roomRef.current===room)setCam(next&&room.localParticipant.permissions?.canPublish===true);
    } catch {
      toast.error(
        "Camera access was blocked. Allow camera permission and try again.",
      );
    } finally {if(roomRef.current===room){mediaLock.current=false;setMediaBusy(false);}}
  };
  const toggleMic = async () => {
    const room = roomRef.current;
    if (!room||status!=="live"||reconnecting||!canPublish||mediaLock.current||(groupRoom&&!authorizedHost)) return;
    mediaLock.current=true;setMediaBusy(true);
    const next = !mic;
    try {
      await room.localParticipant.setMicrophoneEnabled(next);
      if(roomRef.current===room)setMic(next&&room.localParticipant.permissions?.canPublish===true);
    } catch {
      toast.error(
        "Microphone access was blocked. Allow mic permission and try again.",
      );
    } finally {if(roomRef.current===room){mediaLock.current=false;setMediaBusy(false);}}
  };

  const chatSession = /^live-([0-9a-f-]{36})$/.exec(roomId)?.[1];
  return (
    <div className="grid min-w-0 gap-4 lg:grid-cols-[minmax(0,1fr)_280px]">
      <div className="card overflow-hidden">
        <div className="relative aspect-video bg-secondary">
          {status==="live"&&!reconnecting&&<span className="absolute left-3 top-3 z-10 rounded-full bg-destructive px-3 py-1 text-xs font-bold text-destructive-foreground">● LIVE</span>}
          <div ref={stageRef} className="absolute inset-0" />
          <div ref={audioRef} aria-hidden="true" />
          <div
            ref={selfRef}
            className={`absolute bottom-3 right-3 z-10 aspect-video w-1/4 min-w-28 overflow-hidden rounded-lg border-2 border-background bg-muted shadow-lg ${cam ? "" : "hidden"}`}
            aria-label="Your camera"
          />
          {reconnecting && status === "live" && (
            <p role="status" className="absolute left-3 top-3 z-10 rounded-full bg-background px-3 py-1 text-sm">
              Reconnecting to the room…
            </p>
          )}
          {status === "connecting" && (
            <div className="absolute inset-0 grid place-items-center">
              <p role="status" className="text-muted-foreground">Connecting to the room…</p>
            </div>
          )}
          {status === "error" && (
            <div className="absolute inset-0 grid place-items-center p-6 text-center">
              <div className="space-y-2"><p role="alert" className="text-muted-foreground">Room connection unavailable. Check your connection and try again.</p>
                <button type="button" className="btn btn-outline relative z-10" onClick={()=>setAttempt(n=>n+1)}>Retry connection</button></div>
            </div>
          )}
          {status === "live" && participants.length === 0 && authorizedHost && (
            <div className="absolute inset-0 grid place-items-center p-6 text-center">
              <p className="text-muted-foreground">
                You're live! Members will appear on the right as they join —
                shout them out by name.
              </p>
            </div>
          )}
          {status === "live" &&
            participants.length === 0 &&
            !authorizedHost && (
              <div className="absolute inset-0 grid place-items-center">
                <div className="text-center">
                  <Avatar
                    initials={hostName.slice(0, 2).toUpperCase()}
                    size="lg"
                  />
                  <p className="mt-3 font-display text-2xl font-bold">
                    {hostName}
                  </p>
                  <p className="text-muted-foreground">
                    {title} — waiting for the host's video…
                  </p>
                </div>
              </div>
            )}
        </div>
        {roomId.startsWith("live-") && (
          <p className="px-4 text-xs text-muted-foreground">
            When a class is recorded, the recording is limited to the trainer’s camera and microphone. Member audio and video are not included. Recordings require review before publication.
          </p>
        )}
        {roomId.startsWith("oneonone-")&&<p className="px-4 text-xs text-muted-foreground">Private coaching sessions are not recorded automatically. You control your camera and microphone.</p>}
        <div className="flex flex-wrap gap-2 p-4">
          <button
            className="btn btn-ghost"
            type="button" aria-pressed={cam}
            onClick={toggleCam}
            disabled={status !== "live" || reconnecting || !canPublish || mediaBusy}
          >
            {cam ? (
              <Video className="h-4 w-4" />
            ) : (
              <VideoOff className="h-4 w-4" />
            )}
            Camera {cam ? "on" : "off"}
          </button>
          <button
            className="btn btn-ghost"
            type="button" aria-pressed={mic}
            onClick={toggleMic}
            disabled={status !== "live" || reconnecting || !canPublish || mediaBusy || (groupRoom&&!authorizedHost)}
          >
            {mic ? <Mic className="h-4 w-4" /> : <MicOff className="h-4 w-4" />}
            Mic {mic ? "on" : "off"}
          </button>
          <button type="button" className="btn btn-outline ml-auto" onClick={onLeave}>
            Leave room
          </button>
        </div>
        {status === "live" &&
          canSubscribe &&
          waterBreakConnection > 0 &&
          chatSession &&
          s.accountId &&
          roomRef.current && (
            <LiveWaterBreak
              key={waterBreakConnection}
              sessionId={chatSession}
              accountId={s.accountId}
              room={roomRef.current}
              hostControls={authorizedHost}
              connectionEpoch={waterBreakConnection}
            />
          )}
      </div>
      <div className="space-y-4 min-w-0">
        <div className={classroomCameras&&status==="live"?"card p-3 space-y-2":"hidden"} aria-label="Optional member cameras">
          <h3 className="font-semibold">Member cameras</h3>
          <p className="text-xs text-muted-foreground">Members may choose to share their camera after the trainer permits it. Your camera is initially off; turning it on shares your video with people in the class, not the recording.</p>
          <div ref={galleryRef} className="grid grid-cols-2 gap-2"/>
        </div>
        {roomId.startsWith("oneonone-") && <PrivatePaymentGate owner={owner} room={roomId} />}
        {status === "live" &&
          classroomChat &&
          canSubscribe &&
          chatSession &&
          s.accountId && (
            <LiveClassChat
              key={`${s.accountId}:${chatSession}`}
              session={chatSession}
              userId={s.accountId}
              {...(authorizedHost ? { participants } : {})}
            />
          )}
        <div className="card p-4">
          <p className="eyebrow">In the room</p>
          <ul className="mt-3 space-y-2">
            <li className="flex items-center gap-2 text-sm">
              <Avatar size="sm" initials={s.name.slice(0, 2).toUpperCase()} />
              {s.name}{" "}
              <span className="text-xs text-muted-foreground">(you)</span>
            </li>
            {participants.map(({id,name}) => (
              <li key={id} className="flex min-w-0 items-center gap-2 break-words text-sm">
                <Avatar size="sm" initials={name.slice(0, 2).toUpperCase()} />
                {name}
              </li>
            ))}
          </ul>
          {status==="live"&&authorizedHost&&classroomCameras&&chatSession&&<LiveMemberCameraControls session={chatSession} participants={participants}/>}
          {status==="live" && participants.length === 0 && (
            <p className="mt-3 text-xs text-muted-foreground">
              You're the first one here — others will appear as they join.
            </p>
          )}
        </div>
      </div>
    </div>
  );
}
