import { cleanup, render, screen } from "@testing-library/react";
import type { ComponentType, ReactNode } from "react";
import { afterEach, expect, it, vi } from "vitest";
import { Route } from "@/routes/index";

const session = vi.hoisted(() => ({
  signedIn: false,
  accountId: null as string | null,
  authViewer: null as string | null,
  role: "member",
  name: "",
  activeDays: [],
  profile: {},
  extra: {},
  joined: [],
  reservations: [],
  tokens: 0,
}));
vi.mock("@/lib/store", () => ({
  useStore: () => ({ s: session }),
  streak: () => 0,
}));
vi.mock("@/lib/community", () => ({ useUserId: () => session.authViewer }));
vi.mock("@tanstack/react-router", () => ({
  createFileRoute: () => (options: unknown) => ({ options }),
  Link: ({ children, to }: { children: ReactNode; to: string }) => (
    <a href={to}>{children}</a>
  ),
}));
vi.mock("@/components/MemberDashboard", () => ({
  MemberDashboard: ({ accountId }: { accountId: string }) => (
    <p>Private dashboard for {accountId}</p>
  ),
}));
vi.mock("@/components/PickForMe", () => ({
  PickForMe: () => <p>Public workout picker</p>,
}));
vi.mock("@/components/Waitlist", () => ({
  Waitlist: () => <p>Guest waitlist</p>,
}));
vi.mock("@/components/EverydayTryumphs", () => ({
  EverydayTryumphs: () => null,
}));
vi.mock("@/integrations/supabase/client", () => {
  const query = {
    select: () => query,
    eq: () => query,
    order: () => query,
    gte: () => query,
    limit: async () => ({ data: [] }),
  };
  return { supabase: { from: () => query } };
});
afterEach(cleanup);
const Home = Route.options.component as ComponentType;

it("renders the separate member dashboard only for an authenticated member", async () => {
  const { rerender } = render(<Home />);
  expect(
    await screen.findByRole("heading", {
      name: "Fitness that fits real life.",
    }),
  ).toBeInTheDocument();
  expect(
    screen.getByRole("link", { name: "Explore Workouts" }),
  ).toHaveAttribute("href", "/on-demand");
  expect(screen.getByText("Guest waitlist")).toBeInTheDocument();
  expect(screen.queryByText(/Private dashboard/)).not.toBeInTheDocument();

  Object.assign(session, {
    signedIn: true,
    role: "trainer",
    accountId: "trainer",
    authViewer: "trainer",
    name: "Synthetic trainer",
  });
  rerender(<Home />);
  expect(screen.getByText("Public workout picker")).toBeInTheDocument();
  expect(screen.queryByText("Guest waitlist")).not.toBeInTheDocument();
  expect(screen.queryByText(/Private dashboard/)).not.toBeInTheDocument();

  Object.assign(session, {
    role: "member",
    accountId: "member",
    authViewer: "member",
    name: "Synthetic member",
  });
  rerender(<Home />);
  expect(screen.getByText("Private dashboard for member")).toBeInTheDocument();
  expect(screen.queryByText("Public workout picker")).not.toBeInTheDocument();
  session.authViewer = "next-account";
  rerender(<Home />);
  expect(
    screen.queryByText("Private dashboard for member"),
  ).not.toBeInTheDocument();
  expect(screen.getByRole("status")).toHaveTextContent("Loading your home");
});
