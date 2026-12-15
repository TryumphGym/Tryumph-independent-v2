import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import {
  act,
  cleanup,
  fireEvent,
  render,
  screen,
  waitFor,
} from "@testing-library/react";
import type { PropsWithChildren } from "react";
import { afterEach, beforeEach, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  viewer: "member",
  auth: vi.fn(),
  offer: vi.fn(),
  tiers: vi.fn(),
  enabled: vi.fn(),
  subscribe: vi.fn(),
  dashboard: vi.fn(),
  cancel: vi.fn(),
  portal: vi.fn(),
  releases: vi.fn(),
  video: vi.fn(),
}));
vi.mock("@/lib/community", () => ({ useUserId: () => mocks.viewer }));
vi.mock("@/integrations/supabase/client", () => ({
  supabase: {
    auth: { getUser: mocks.auth },
    rpc: (name: string) => ({
      abortSignal:
        name === "creator_membership_tiers" ? mocks.tiers : name === "creator_workouts" ? mocks.releases : mocks.offer,
    }),
  },
}));
vi.mock("@/lib/creator.functions", () => ({
  creatorCheckoutEnabled: mocks.enabled,
  subscribeToCreator: mocks.subscribe,
  getCreatorDashboard: mocks.dashboard,
  cancelCreatorSubscription: mocks.cancel,
  creatorPaymentPortal: mocks.portal,
  saveCreatorOffer: vi.fn(),
  setCreatorVideoAudience: vi.fn(),
  getCreatorVideo: mocks.video,
}));
vi.mock("@tanstack/react-router", () => ({
  Link: ({ children }: PropsWithChildren) => <a href="/account">{children}</a>,
}));
vi.mock("./OnDemandPlayer", () => ({
  OnDemandPlayer: ({ initialUrl }: { initialUrl: string }) => <span aria-label="Playback grant">{initialUrl}</span>,
}));
vi.mock("./CreatorTierWizard", () => ({ CreatorTierWizard: () => null }));
import { CreatorMembership, CreatorVideos, MemberSubscriptions } from "./CreatorMembership";

const legacy = {
  trainerId: "coach",
  title: "Legacy plan",
  description: "Historical plan",
  priceCents: 1600,
  enabled: true,
  subscribed: false,
};
const benefits = {
  scheduledLives: false,
  memberOnlyLives: false,
  liveClassesPerMonth: 0,
  programAccess: "none",
  memberVideos: false,
  earlyAccess: false,
  trybePosts: true,
};
const tiers = [
  {
    tierNo: 1,
    revision: -11,
    title: "First tier",
    description: "",
    priceCents: 1999,
    benefits,
  },
  {
    tierNo: 2,
    revision: -22,
    title: "Second tier",
    description: "",
    priceCents: 2999,
    benefits,
  },
];
const current = {
  id: "order",
  trainerId: "coach",
  priceCents: 1999,
  billingStatus: "active",
  hasAccess: true,
  cancelAtPeriodEnd: false,
};

function renderInQuery(node: React.ReactNode) {
  const client = new QueryClient({
    defaultOptions: { queries: { retry: false } },
  });
  const view = (value: React.ReactNode) => (
    <QueryClientProvider client={client}>{value}</QueryClientProvider>
  );
  const result = render(view(node));
  return {
    ...result,
    update: (value: React.ReactNode) => result.rerender(view(value)),
  };
}

beforeEach(() => {
  mocks.viewer = "member";
  mocks.auth.mockImplementation(async () => ({
    data: { user: { id: mocks.viewer } },
  }));
  mocks.releases.mockResolvedValue({ data: [], error: null });
  mocks.offer.mockResolvedValue({ data: legacy, error: null });
  mocks.tiers.mockResolvedValue({ data: tiers, error: null });
  mocks.enabled.mockResolvedValue(true);
  mocks.dashboard.mockResolvedValue({ subscriptions: [current] });
});
afterEach(() => {
  cleanup();
  vi.resetAllMocks();
  vi.restoreAllMocks();
});

it("withholds a legacy purchase when the published tiers cannot be fetched, then retries", async () => {
  mocks.tiers.mockResolvedValueOnce({
    data: null,
    error: new Error("synthetic error"),
  });
  renderInQuery(<CreatorMembership trainerId="coach" />);
  expect(await screen.findByRole("alert")).toHaveTextContent(
    "Membership information unavailable",
  );
  expect(screen.queryByText("Legacy plan")).toBeNull();
  expect(
    screen.queryByRole("button", { name: "Subscribe to this trainer" }),
  ).toBeNull();
  fireEvent.click(
    screen.getByRole("button", { name: "Retry membership information" }),
  );
  expect(
    await screen.findByRole("heading", { name: "First tier" }),
  ).toBeVisible();
});

it("requires current revision consent and binds checkout to the selected tier", async () => {
  mocks.subscribe.mockRejectedValue(new Error("Stop before sandbox checkout"));
  renderInQuery(<CreatorMembership trainerId="coach" />);
  const subscribe = await screen.findByRole("button", {
    name: "Subscribe to this trainer",
  });
  fireEvent.click(screen.getByRole("checkbox"));
  expect(subscribe).toBeEnabled();
  fireEvent.change(screen.getByRole("combobox"), { target: { value: "2" } });
  expect(subscribe).toBeDisabled();
  fireEvent.click(screen.getByRole("checkbox"));
  fireEvent.click(subscribe);
  await screen.findByText("Stop before sandbox checkout");
  expect(mocks.subscribe).toHaveBeenCalledWith({
    data: {
      owner: "member",
      trainerId: "coach",
      consent: "monthly-auto-renew-v1",
      tier: { tierNo: 2, revision: -22 },
    },
  });
});

it("fails closed on availability errors and leaves disabled checkout unavailable after recovery", async () => {
  mocks.enabled
    .mockRejectedValueOnce(new Error("synthetic failure"))
    .mockResolvedValue(false);
  renderInQuery(<CreatorMembership trainerId="coach" />);
  fireEvent.click(
    await screen.findByRole("button", { name: "Retry membership information" }),
  );
  await screen.findByText(/New paid subscriptions are not active yet/);
  expect(
    screen.queryByRole("button", { name: "Subscribe to this trainer" }),
  ).toBeNull();
  expect(mocks.subscribe).not.toHaveBeenCalled();
});

it("serializes portal requests and rejects a portal returned after the viewer changes", async () => {
  let resolve!: (value: { url: string }) => void;
  mocks.portal.mockImplementationOnce(
    () =>
      new Promise((value) => {
        resolve = value;
      }),
  );
  const view = renderInQuery(<MemberSubscriptions />);
  const portal = await screen.findByRole("button", {
    name: "Manage membership payment method",
  });
  act(() => {
    portal.click();
    portal.click();
  });
  await waitFor(() => expect(mocks.portal).toHaveBeenCalledOnce());
  expect(portal).toBeDisabled();
  mocks.viewer = "different";
  mocks.dashboard.mockResolvedValue({ subscriptions: [] });
  view.update(<MemberSubscriptions />);
  await act(async () => resolve({ url: "https://portal.fixture.invalid" }));
  expect(await screen.findByText(/No trainer subscriptions/)).toBeVisible();
  expect(
    screen.queryByRole("button", { name: "Manage membership payment method" }),
  ).toBeNull();
  expect(mocks.auth).toHaveBeenCalledOnce();
});

it("retries subscription fetch and serializes cancellation before refreshing paid access", async () => {
  vi.spyOn(window, "confirm").mockReturnValue(true);
  mocks.dashboard
    .mockRejectedValueOnce(new Error("Unavailable"))
    .mockResolvedValueOnce({ subscriptions: [current] })
    .mockResolvedValue({
      subscriptions: [{ ...current, cancelAtPeriodEnd: true }],
    });
  let complete!: () => void;
  mocks.cancel.mockImplementationOnce(
    () =>
      new Promise<void>((value) => {
        complete = value;
      }),
  );
  renderInQuery(<MemberSubscriptions />);
  fireEvent.click(
    await screen.findByRole("button", { name: "Retry memberships" }),
  );
  const cancel = await screen.findByRole("button", {
    name: "Cancel future renewal",
  });
  act(() => {
    cancel.click();
    cancel.click();
  });
  await waitFor(() =>
    expect(mocks.cancel).toHaveBeenCalledExactlyOnceWith({
      data: { owner: "member", orderId: "order" },
    }),
  );
  await act(async () => complete());
  expect(
    await screen.findByText(/Renewal cancelled; paid access continues/),
  ).toBeVisible();
  expect(screen.getByText(/Paid access active/)).toBeVisible();
});


const release = {
  id: "video-fixture", title: "Trainer fixture", minutes: 25,
  level: "Beginner", category: "Strength", equipment: "", audience: "subscribers",
  isPublic: false,
};

it("recovers a failed release list and hides a completed playback grant after an account switch", async () => {
  mocks.releases.mockResolvedValueOnce({ data: null, error: new Error("offline") });
  mocks.releases.mockResolvedValueOnce({ data: [release], error: null });
  let finish!: (value: { url: string; expiresAt: number }) => void;
  mocks.video.mockReturnValue(new Promise((resolve) => { finish = resolve; }));
  const view = <CreatorVideos trainerId="coach" />;
  const ui = renderInQuery(view);
  expect(screen.getByRole("status")).toHaveTextContent("Loading video releases");
  expect(await screen.findByRole("alert")).toHaveTextContent("Could not load video releases");
  fireEvent.click(screen.getByRole("button", { name: "Retry video releases" }));
  const play = await screen.findByRole("button", { name: "Play subscriber workout" });
  fireEvent.click(play);
  fireEvent.click(play);
  await waitFor(() => expect(mocks.video).toHaveBeenCalledExactlyOnceWith({
    data: { videoId: "video-fixture", owner: "member" },
  }));
  mocks.viewer = "other-member";
  ui.update(<CreatorVideos trainerId="coach" />);
  expect(await screen.findByText("No video releases yet.")).toBeVisible();
  await act(async () => finish({ url: "private-grant", expiresAt: Date.now() + 60000 }));
  expect(screen.queryByLabelText("Playback grant")).toBeNull();
});

it("defaults signed-out visitors to sign-in instead of offering a playback action", async () => {
  mocks.viewer = "";
  mocks.releases.mockResolvedValueOnce({ data: [release], error: null });
  renderInQuery(<CreatorVideos trainerId="coach" />);
  expect(await screen.findByRole("link", { name: "Sign in to check access" })).toBeVisible();
  expect(screen.queryByRole("button", { name: "Play subscriber workout" })).toBeNull();
  expect(mocks.video).not.toHaveBeenCalled();
});
