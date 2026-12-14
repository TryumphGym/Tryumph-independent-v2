vi.mock("./MemberWorkoutPlaybackProgress", () => ({ MemberWorkoutPlaybackProgress: () => null }));
import {
  act,
  cleanup,
  fireEvent,
  render,
  screen,
} from "@testing-library/react";
import { afterEach, describe, it, expect, vi } from "vitest";
vi.mock("@tanstack/react-start", () => ({ useServerFn: (fn: unknown) => fn }));
vi.mock("@/lib/videos.functions", () => ({
  getVideoUrl: vi
    .fn()
    .mockResolvedValue(
      "https://iframe.mediadelivery.net/embed/123/video?token=public",
    ),
}));
vi.mock("./WaterBreakSponsor", () => ({ WaterBreakSponsor: () => null }));
// These tests exercise the Bunny iframe protocol, not Supabase or the
// comments/feedback APIs. Never use hosted credentials for unit tests.
vi.mock("@/integrations/supabase/client", () => ({
  supabase: {
    rpc: vi.fn().mockResolvedValue({ data: null, error: null }),
  },
}));
vi.mock("./WorkoutFeedback", () => ({ WorkoutFeedback: () => null }));
vi.mock("./WorkoutComments", () => ({ WorkoutComments: () => null }));
import { OnDemandPlayer } from "./OnDemandPlayer";
import { getVideoUrl } from "@/lib/videos.functions";
import { supabase } from "@/integrations/supabase/client";
afterEach(cleanup);
describe("Bunny player synchronization without changing marked-water-break rules", () => {
  it("seeks a newly selected demonstration to the existing step time and accepts events only from its own frame", async () => {
    const play = vi.fn(),
      pause = vi.fn();
    const url =
      "https://iframe.mediadelivery.net/embed/999/video?token=fixture";
    render(
      <OnDemandPlayer
        video={{
          id: "protected",
          title: "Approved demo",
          minutes: 20,
          breaks: [],
          break_seconds: 0,
        }}
        initialUrl={url}
        synchronization={{
          elapsed: 45,
          paused: true,
          onPlay: play,
          onPause: pause,
        }}
        onClose={() => {}}
      />,
    );
    const frame = await screen.findByTitle<HTMLIFrameElement>("Approved demo");
    const post = vi.spyOn(frame.contentWindow!, "postMessage");
    act(() => {
      window.dispatchEvent(
        new MessageEvent("message", {
          origin: "https://iframe.mediadelivery.net",
          source: frame.contentWindow,
          data: { context: "player.js", event: "ready" },
        }),
      );
    });
    expect(post).toHaveBeenCalledWith(
      expect.objectContaining({ method: "setCurrentTime", value: 45 }),
      "https://iframe.mediadelivery.net",
    );
    expect(post).toHaveBeenCalledWith(
      expect.objectContaining({ method: "pause" }),
      "https://iframe.mediadelivery.net",
    );
    act(() =>
      window.dispatchEvent(
        new MessageEvent("message", {
          origin: "https://untrusted.invalid",
          source: frame.contentWindow,
          data: { context: "player.js", event: "play" },
        }),
      ),
    );
    expect(play).not.toHaveBeenCalled();
    act(() =>
      window.dispatchEvent(
        new MessageEvent("message", {
          origin: "https://iframe.mediadelivery.net",
          source: frame.contentWindow,
          data: { context: "player.js", event: "play" },
        }),
      ),
    );
    expect(play).toHaveBeenCalledOnce();
  });
  it("does not insert advertising when no water breaks are marked", async () => {
    render(
      <OnDemandPlayer
        video={{
          id: "free-no-break",
          title: "No break workout",
          minutes: 20,
          breaks: [],
          break_seconds: 0,
        }}
        onClose={() => {}}
      />,
    );
    const frame =
      await screen.findByTitle<HTMLIFrameElement>("No break workout");
    for (const seconds of [177, 179, 180]) {
      act(() =>
        window.dispatchEvent(
          new MessageEvent("message", {
            origin: "https://iframe.mediadelivery.net",
            source: frame.contentWindow,
            data: {
              context: "player.js",
              event: "timeupdate",
              value: { seconds },
            },
          }),
        ),
      );
    }
    expect(screen.queryByText("Water break 💧")).not.toBeInTheDocument();
  });

  it("opens one water break at the trainer-marked crossing and keeps playback ad-free when seeking back", async () => {
    render(
      <OnDemandPlayer
        video={{
          id: "marked-break",
          title: "Workout with one water break",
          minutes: 20,
          breaks: [180],
          break_seconds: 15,
        }}
        onClose={() => {}}
      />,
    );
    const frame = await screen.findByTitle<HTMLIFrameElement>(
      "Workout with one water break",
    );
    const advance = (seconds: number) =>
      act(() =>
        window.dispatchEvent(
          new MessageEvent("message", {
            origin: "https://iframe.mediadelivery.net",
            source: frame.contentWindow,
            data: {
              context: "player.js",
              event: "timeupdate",
              value: { seconds },
            },
          }),
        ),
      );

    advance(177);
    advance(179);
    expect(screen.queryByText("Water break 💧")).not.toBeInTheDocument();
    advance(180);
    expect(screen.getByText("Water break 💧")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Resume now" }));
    advance(179);
    advance(180);
    expect(screen.queryByText("Water break 💧")).not.toBeInTheDocument();
  });
});

describe("workout playback source", () => {
  const workout = {
    id: "old",
    title: "Old workout",
    minutes: 20,
    breaks: [],
    break_seconds: 0,
  };
  const previousUrl =
    "https://iframe.mediadelivery.net/embed/123/old?token=old";
  const currentUrl =
    "https://iframe.mediadelivery.net/embed/123/current?token=current";

  it("ignores a signing response that resolves after the selected workout changes", async () => {
    let finishOldRequest!: (url: string) => void;
    vi.mocked(getVideoUrl)
      .mockImplementationOnce(
        () =>
          new Promise((resolve) => {
            finishOldRequest = resolve;
          }),
      )
      .mockResolvedValueOnce(currentUrl);
    const { rerender } = render(
      <OnDemandPlayer video={workout} onClose={() => {}} />,
    );
    rerender(
      <OnDemandPlayer
        video={{ ...workout, id: "current", title: "Current workout" }}
        onClose={() => {}}
      />,
    );
    const iframe = await screen.findByTitle("Current workout");
    expect(iframe).toHaveAttribute("src", currentUrl);
    await act(async () => finishOldRequest(previousUrl));
    expect(screen.getByTitle("Current workout")).toHaveAttribute(
      "src",
      currentUrl,
    );
  });

  it("offers an accessible retry after the playback URL request fails", async () => {
    vi.mocked(getVideoUrl)
      .mockRejectedValueOnce(new Error("Please retry"))
      .mockResolvedValueOnce(currentUrl);
    render(<OnDemandPlayer video={workout} onClose={() => {}} />);
    expect(await screen.findByRole("alert")).toHaveTextContent(
      "Unable to open this workout",
    );
    expect(screen.queryByRole("status")).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Retry playback" }));
    expect(await screen.findByTitle(workout.title)).toHaveAttribute(
      "src",
      currentUrl,
    );
    expect(screen.queryByRole("alert")).not.toBeInTheDocument();
  });
});

it("keeps trainer modification guidance available in the public workout player", async () => {
  render(
    <OnDemandPlayer
      video={{
        id: "modifications",
        title: "Approved chair workout",
        minutes: 15,
        breaks: [],
        break_seconds: 0,
        modification_notes: "Use a stable chair for the seated option.",
      }}
      onClose={() => {}}
    />,
  );
  expect(
    screen.getByText("Trainer’s workout modifications"),
  ).toBeInTheDocument();
  expect(
    screen.getByText("Use a stable chair for the seated option."),
  ).toBeInTheDocument();
  expect(
    await screen.findByTitle("Approved chair workout"),
  ).toBeInTheDocument();
});

it("reports incremental viewing from the trusted frame and excludes forward seeks", async () => {
  const { supabase } = await import("@/integrations/supabase/client");
  const rpc = vi.mocked(supabase.rpc);
  rpc.mockClear();
  rpc.mockResolvedValueOnce({
    data: "synthetic-playback",
    error: null,
  } as never);
  render(
    <OnDemandPlayer
      video={{
        id: "report-fixture",
        title: "Report fixture",
        minutes: 20,
        breaks: [],
        break_seconds: 0,
      }}
      initialUrl="https://iframe.mediadelivery.net/embed/999/report"
      onClose={() => {}}
    />,
  );
  const frame = await screen.findByTitle<HTMLIFrameElement>("Report fixture");
  const tick = (seconds: number) =>
    window.dispatchEvent(
      new MessageEvent("message", {
        origin: "https://iframe.mediadelivery.net",
        source: frame.contentWindow,
        data: { context: "player.js", event: "timeupdate", value: { seconds } },
      }),
    );
  await act(async () => {
    tick(1);
  });
  act(() => {
    tick(100);
    for (let seconds = 101; seconds <= 114; seconds++) tick(seconds);
  });
  expect(rpc).toHaveBeenCalledWith("start_creator_playback", {
    p_video: "report-fixture",
  });
  expect(rpc).toHaveBeenCalledWith("report_creator_playback", {
    p_id: "synthetic-playback",
    p_seconds: 15,
  });
  expect(
    rpc.mock.calls.filter(([name]) => name === "report_creator_playback"),
  ).toHaveLength(1);
});

it("names the native playback region and recovers from a media error", async () => {
  render(
    <OnDemandPlayer
      video={{ id: "native", title: "Native workout", minutes: 10, breaks: [], break_seconds: 0 }}
      initialUrl="https://fixture.invalid/workout.mp4"
      onClose={() => {}}
    />,
  );
  const player = await screen.findByLabelText("Native workout", { selector: "video" });
  expect(screen.getByRole("region", { name: "Native workout" })).toContainElement(player);
  expect(player).toHaveAttribute("playsinline");
  fireEvent.error(player);
  expect(screen.getByRole("alert")).toHaveTextContent("Unable to open this workout");
  fireEvent.click(screen.getByRole("button", { name: "Retry playback" }));
  expect(await screen.findByLabelText("Native workout", { selector: "video" })).toBeInTheDocument();
});

it("keeps fullscreen requests on the player surface and offers a fallback when unavailable",async()=>{
 render(<OnDemandPlayer video={{id:"fullscreen-fixture",title:"Fullscreen fixture",minutes:10,breaks:[],break_seconds:0}} initialUrl="https://fixture.invalid/workout.mp4" onClose={()=>{}}/>);
 const button=await screen.findByRole("button",{name:"Fullscreen workout"});
 fireEvent.click(button);
 await screen.findByText(/Fullscreen is unavailable in this browser/);
 expect(button).toHaveAttribute("aria-pressed","false");
});

it("enters and exits the containing fullscreen surface with named control and keeps the water-break overlay inside",async()=>{
 let current:Element|null=null;
 const before=Object.getOwnPropertyDescriptor(document,"fullscreenElement");
 const beforeExit=Object.getOwnPropertyDescriptor(document,"exitFullscreen");
 Object.defineProperty(document,"fullscreenElement",{configurable:true,get:()=>current});
 const exit=vi.fn(async()=>{current=null;document.dispatchEvent(new Event("fullscreenchange"));});
 Object.defineProperty(document,"exitFullscreen",{configurable:true,value:exit});
 const close=vi.fn();
 const r=render(<OnDemandPlayer video={{id:"fullscreen-success",title:"Fullscreen success fixture",minutes:20,breaks:[180],break_seconds:15}} initialUrl="https://iframe.mediadelivery.net/embed/999/fullscreen-fixture" onClose={close}/>);
 try{
  const frame=await screen.findByTitle<HTMLIFrameElement>("Fullscreen success fixture");
  const button=screen.getByRole("button",{name:"Fullscreen workout"});
  const surface=button.parentElement!;
  const enter=vi.fn(async()=>{current=surface;document.dispatchEvent(new Event("fullscreenchange"));});
  Object.defineProperty(surface,"requestFullscreen",{configurable:true,value:enter});
  await act(async()=>{fireEvent.click(button);});
  expect(enter).toHaveBeenCalledOnce();
  expect(current).toBe(surface);
  expect(screen.getByRole("button",{name:"Exit fullscreen"})).toHaveAttribute("aria-pressed","true");
  for(const seconds of [177,179,180])act(()=>window.dispatchEvent(new MessageEvent("message",{origin:"https://iframe.mediadelivery.net",source:frame.contentWindow,data:{context:"player.js",event:"timeupdate",value:{seconds}}})));
  expect(surface).toContainElement(screen.getByText("Water break 💧"));
  await act(async()=>{fireEvent.click(screen.getByRole("button",{name:"Exit fullscreen"}));});
  expect(exit).toHaveBeenCalledOnce();
  expect(screen.getByRole("button",{name:"Fullscreen workout"})).toHaveAttribute("aria-pressed","false");
 }finally{r.unmount();if(before)Object.defineProperty(document,"fullscreenElement",before);else Reflect.deleteProperty(document,"fullscreenElement");if(beforeExit)Object.defineProperty(document,"exitFullscreen",beforeExit);else Reflect.deleteProperty(document,"exitFullscreen");}
});
it("exposes keyboard-accessible play and pause buttons, disabled until the trusted player is ready",async()=>{
 render(<OnDemandPlayer video={{id:"accessible-playback",title:"Accessible fixture",minutes:20,breaks:[],break_seconds:0}} initialUrl="https://iframe.mediadelivery.net/embed/999/accessible-fixture" onClose={()=>{}}/>);
 const frame=await screen.findByTitle<HTMLIFrameElement>("Accessible fixture");
 const play=screen.getByRole("button",{name:"Play workout"}),pause=screen.getByRole("button",{name:"Pause workout"});
 expect(play).toBeDisabled();
 expect(pause).toBeDisabled();
 const send=vi.spyOn(frame.contentWindow!,"postMessage");
 act(()=>window.dispatchEvent(new MessageEvent("message",{origin:"https://iframe.mediadelivery.net",source:frame.contentWindow,data:{context:"player.js",event:"ready"}})));
 expect(play).toBeEnabled();
 expect(pause).toBeEnabled();
 fireEvent.click(play);fireEvent.click(pause);
 expect(send).toHaveBeenCalledWith(expect.objectContaining({method:"play"}),"https://iframe.mediadelivery.net");
 expect(send).toHaveBeenCalledWith(expect.objectContaining({method:"pause"}),"https://iframe.mediadelivery.net");
});

it("attributes a search launch only after an authorized playback start", async () => {
  const rpc = vi.mocked(supabase.rpc);
  rpc.mockClear();
  rpc.mockResolvedValueOnce({ data: "accepted-playback", error: null } as never);
  render(
    <OnDemandPlayer
      video={{ id: "search-fixture", title: "Search result", minutes: 20, breaks: [], break_seconds: 0 }}
      memberOwner="signed-in-member"
      fromPublicWorkoutSearch
      onClose={() => {}}
    />,
  );
  const frame = await screen.findByTitle<HTMLIFrameElement>("Search result");
  expect(rpc).not.toHaveBeenCalledWith("record_public_workout_search_start", expect.anything());
  await act(async () => {
    for (const seconds of [1, 2]) {
      window.dispatchEvent(new MessageEvent("message", {
        origin: "https://iframe.mediadelivery.net",
        source: frame.contentWindow,
        data: { context: "player.js", event: "timeupdate", value: { seconds } },
      }));
    }
  });
  expect(rpc.mock.calls.filter(([name]) => name === "record_public_workout_search_start")).toEqual([
    ["record_public_workout_search_start", { p_playback: "accepted-playback" }],
  ]);
});

it("offers only native caption and subtitle tracks actually available on the media",async()=>{
 render(<OnDemandPlayer video={{id:"caption-fixture",title:"Caption fixture",minutes:20,breaks:[],break_seconds:0}} initialUrl="https://fixture.invalid/captions.mp4" onClose={()=>{}}/>);
 const video=await screen.findByLabelText<HTMLVideoElement>("Caption fixture",{selector:"video"});
 expect(screen.queryByLabelText("Workout captions")).not.toBeInTheDocument();
 const captions={kind:"captions",label:"English",language:"en",mode:"disabled"};
 const subtitles={kind:"subtitles",label:"Spanish",language:"es",mode:"disabled"};
 const metadata={kind:"metadata",label:"Internal",language:"",mode:"hidden"};
 Object.defineProperty(video,"textTracks",{configurable:true,value:[captions,subtitles,metadata]});
 fireEvent.loadedMetadata(video);
 const select=await screen.findByLabelText("Workout captions");
 expect(screen.queryByRole("option",{name:"Internal"})).not.toBeInTheDocument();
 fireEvent.change(select,{target:{value:"0"}});
 expect(captions.mode).toBe("showing");
 expect(subtitles.mode).toBe("disabled");
 fireEvent.change(select,{target:{value:"1"}});
 expect(captions.mode).toBe("disabled");
 expect(subtitles.mode).toBe("showing");
 fireEvent.change(select,{target:{value:""}});
 expect(subtitles.mode).toBe("disabled");
 expect(metadata.mode).toBe("hidden");
});


it("keeps approved workout preparation information available outside the video frame", () => {
  render(<OnDemandPlayer
    video={{
      id: "fixture-workout", title: "Fixture strength workout", minutes: 24,
      breaks: [], break_seconds: 0, category: "Strength", level: "Beginner",
      intensity: "Gentle", required_equipment: ["Exercise mat"],
      optional_equipment: ["Yoga block"], modification_notes: "Use a chair for support.",
    }}
    initialUrl="https://iframe.mediadelivery.net/embed/999/video?token=fixture"
    onClose={() => {}}
  />);
  const player = screen.getByRole("region", { name: "Fixture strength workout" });
  expect(player).toHaveTextContent("Duration24 minutes");
  expect(player).toHaveTextContent("DifficultyBeginner");
  expect(player).toHaveTextContent("IntensityGentle");
  expect(player).toHaveTextContent("Required equipmentExercise mat");
  expect(player).toHaveTextContent("Optional equipmentYoga block");
  expect(screen.getByText("Trainer’s workout modifications").closest("details")).toHaveTextContent("Use a chair for support.");
});
