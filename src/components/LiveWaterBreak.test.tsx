// @vitest-environment jsdom
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import {
  act,
  cleanup,
  fireEvent,
  render,
  screen,
  waitFor,
} from "@testing-library/react";
import { DataPacket_Kind, type Room } from "livekit-client";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { LiveWaterBreak } from "./LiveWaterBreak";

const server = vi.hoisted(() => ({ read: vi.fn(), update: vi.fn() }));
vi.mock("@tanstack/react-start", () => ({ useServerFn: (fn: unknown) => fn }));
vi.mock("@/lib/live-water-break.functions", () => ({
  getLiveWaterBreakState: server.read,
  setLiveWaterBreakState: server.update,
}));
vi.mock("./LiveWaterBreakSponsor", () => ({
  LiveWaterBreakSponsor: () => <div>Optional sponsorship</div>,
}));

const sessionId = "357253f1-adea-4d19-b6d0-d714115607c7";
const breakId = "63f613ef-65fd-48be-a672-0c71eff5943b";

function classroom(isHost: boolean, breakActive: boolean, duration = 60_000) {
  const now = Date.now();
  return {
    isHost,
    breakId: breakActive ? breakId : null,
    endsAt: breakActive ? new Date(now + duration).toISOString() : null,
    serverTime: new Date(now).toISOString(),
  };
}

function renderBreak(hostControls: boolean) {
  type Listener = (
    bytes: Uint8Array,
    sender: unknown,
    kind: number,
    topic: string,
  ) => void;
  let listener: Listener | undefined;
  const publishData = vi.fn().mockResolvedValue(undefined);
  const room = {
    on: (_: string, callback: Listener) => {
      listener = callback;
    },
    off: () => {
      listener = undefined;
    },
    localParticipant: {
      permissions: { canPublishData: hostControls },
      publishData,
    },
  };
  const client = new QueryClient();
  render(
    <QueryClientProvider client={client}>
      <button type="button">Classroom emergency chat</button>
      <LiveWaterBreak
        sessionId={sessionId}
        accountId={hostControls ? "trainer" : "member"}
        room={room as unknown as Room}
        connectionEpoch={1}
        hostControls={hostControls}
      />
    </QueryClientProvider>,
  );
  return {
    publishData,
    receive(message: string, canPublish: boolean) {
      act(() =>
        listener?.(
          new TextEncoder().encode(message),
          { permissions: { canPublish, canPublishData: canPublish } },
          DataPacket_Kind.RELIABLE,
          "tryumph.water-break",
        ),
      );
    },
  };
}

beforeEach(() => vi.resetAllMocks());
afterEach(cleanup);

it("removes sponsorship immediately on host resume and leaves emergency communication available", async () => {
  server.read.mockResolvedValue(classroom(false, true));
  const room = renderBreak(false);
  expect(await screen.findByText("Optional sponsorship")).toBeInTheDocument();
  room.receive(`resume:${breakId}`, false);
  expect(screen.getByText("Optional sponsorship")).toBeInTheDocument();
  room.receive(`resume:${breakId}`, true);
  expect(screen.queryByText("Optional sponsorship")).not.toBeInTheDocument();
  expect(
    screen.getByRole("button", { name: "Classroom emergency chat" }),
  ).toBeEnabled();
  expect(
    screen.queryByRole("button", { name: "Start Water Break" }),
  ).not.toBeInTheDocument();
  await waitFor(() => expect(server.read).toHaveBeenCalledTimes(2));
  expect(screen.queryByText("Optional sponsorship")).not.toBeInTheDocument();
});

it("requires both authorized provider controls and host state, and reuses the start ID after an interrupted response", async () => {
  server.read.mockResolvedValue(classroom(true, false));
  server.update
    .mockRejectedValueOnce(new Error("offline"))
    .mockImplementation(async ({ data }) =>
      data.action === "start"
        ? { ...classroom(true, true), breakId: data.breakId }
        : classroom(true, false),
    );
  const room = renderBreak(true);
  const start = await screen.findByRole("button", {
    name: "Start Water Break",
  });
  fireEvent.click(start);
  expect(await screen.findByRole("alert")).toHaveTextContent(
    "could not be confirmed",
  );
  fireEvent.click(start);
  const resume = await screen.findByRole("button", { name: "Resume Workout" });
  expect(screen.queryByText("Optional sponsorship")).not.toBeInTheDocument();
  fireEvent.click(resume);
  expect(
    await screen.findByRole("button", { name: "Start Water Break" }),
  ).toBeEnabled();
  const id = server.update.mock.calls[0]?.[0]?.data.breakId;
  expect(server.update.mock.calls.map(([{ data }]) => data)).toEqual([
    { sessionId, action: "start", breakId: id },
    { sessionId, action: "start", breakId: id },
    { sessionId, action: "resume", breakId: id },
  ]);
  expect(room.publishData).toHaveBeenCalledTimes(3);
});

it.each([
  ["gate off", null],
  ["already expired", classroom(false, true, -1)],
  ["permission denied", classroom(false, false)],
])("offers no sponsorship or control when %s", async (_, response) => {
  server.read.mockResolvedValue(response);
  renderBreak(true);
  await waitFor(() => expect(server.read).toHaveBeenCalled());
  expect(screen.queryByText("Optional sponsorship")).not.toBeInTheDocument();
  expect(
    screen.queryByRole("button", { name: "Start Water Break" }),
  ).not.toBeInTheDocument();
});

it("ends optional media at the canonical expiry without waiting for another state read", async () => {
  server.read.mockResolvedValue(classroom(false, true, 500));
  renderBreak(false);
  expect(await screen.findByText("Optional sponsorship")).toBeInTheDocument();
  await waitFor(() =>
    expect(screen.queryByText("Optional sponsorship")).not.toBeInTheDocument(),
  );
  expect(server.read).toHaveBeenCalledTimes(1);
  expect(
    screen.getByRole("button", { name: "Classroom emergency chat" }),
  ).toBeEnabled();
});

it("fails closed while sponsorship state is unavailable", async () => {
  server.read.mockRejectedValue(new Error("network unavailable"));
  renderBreak(true);
  expect(await screen.findByRole("alert")).toHaveTextContent(
    "live classroom can continue",
  );
  expect(screen.queryByText("Optional sponsorship")).not.toBeInTheDocument();
  expect(
    screen.queryByRole("button", { name: "Start Water Break" }),
  ).not.toBeInTheDocument();
});
