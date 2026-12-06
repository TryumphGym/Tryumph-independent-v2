import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import {
  cleanup,
  fireEvent,
  render,
  screen,
  within,
} from "@testing-library/react";
import type { ReactNode } from "react";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { emptyExtra } from "@/lib/store";
import { MemberDashboard } from "./MemberDashboard";

vi.mock("@tanstack/react-router", () => ({
  Link: ({
    children,
    to,
    hash,
  }: {
    children: ReactNode;
    to: string;
    hash?: string;
  }) => <a href={hash ? `${to}#${hash}` : to}>{children}</a>,
}));
vi.mock("./MemberAccountability", () => ({
  MemberAccountability: () => <section aria-label="Quick progress logging" />,
}));
vi.mock("./OnDemandPlayer", () => ({
  OnDemandPlayer: ({ video }: { video: { title: string } }) => (
    <p>Now playing {video.title}</p>
  ),
}));

const trainer = "11111111-1111-4111-8111-111111111111";
const mock = vi.hoisted(() => ({
  account: "account-a",
  reads: [] as { table: string; filters: unknown[][] }[],
  rpc: vi.fn(),
}));

vi.mock("@/integrations/supabase/client", () => {
  const from = (table: string) => {
    const filters: unknown[][] = [];
    const query = {
      select: () => query,
      eq: (key: string, value: string) => {
        filters.push(["eq", key, value]);
        return query;
      },
      in: (key: string, value: string[]) => {
        filters.push(["in", key, value]);
        return query;
      },
      gte: (key: string, value: string | number) => {
        filters.push(["gte", key, value]);
        return query;
      },
      lte: (key: string, value: number) => {
        filters.push(["lte", key, value]);
        return query;
      },
      order: () => query,
      limit: () => query,
      abortSignal: async () => {
        mock.reads.push({ table, filters });
        let data: unknown[] = [];
        if (table === "public_workout_catalog") {
          const duration = filters.find((f) => f[0] === "lte")?.[2];
          const followed = filters.some(
            (f) => f[0] === "in" && f[1] === "user_id",
          );
          data = followed
            ? [{ id: "new-workout", title: "Followed workout" }]
            : (duration === 5
                ? ["Quick mobility", "Quick strength"]
                : ["Twenty-minute mobility"]
              ).map((title, i) => ({
                id: title,
                title,
                minutes: duration,
                category: i ? "Strength" : "Mobility",
                level: "Beginner",
                equipment: "",
                required_equipment: [],
                pregnancy_safe: false,
                discovery_tags: [],
                breaks: [],
                break_seconds: 0,
              }));
        }
        if (
          table === "trybe_memberships" &&
          filters.some((f) => f[1] === "user_id" && f[2] === "account-a")
        )
          data = [{ trybe_id: "private-trybe" }];
        if (
          table === "member_fitness_goals" &&
          filters.some((f) => f[1] === "user_id" && f[2] === "account-a") &&
          filters.some((f) => f[1] === "completed" && f[2] === false)
        )
          data = [{ id: "goal", title: "Private weekday mobility goal" }];
        if (table === "posts")
          data = [
            {
              id: "preview",
              trybe: "private-trybe",
              kind: "Post",
              text: "Private Trybe preview",
            },
          ];
        if (table === "discoverable_programs")
          data = filters.some((filter) => filter[1] === "summary->>mode")
            ? [
                {
                  id: "program-a",
                  title: "Strength plan",
                  discovery_focus_tags: ["strength"],
                },
                {
                  id: "program-b",
                  title: "Endurance plan",
                  discovery_focus_tags: ["endurance"],
                },
              ]
            : [{ id: "new-program", title: "Followed program" }];
        if (table === "discoverable_lives")
          data = [
            {
              id: "new-live",
              title: "Followed live class",
              starts_at: "2026-12-04T12:00:00Z",
            },
          ];
        return { data, error: null };
      },
    };
    return query;
  };
  return { supabase: { from, rpc: mock.rpc } };
});

beforeEach(() => {
  mock.account = "account-a";
  mock.reads.length = 0;
  mock.rpc.mockImplementation((name: string) => {
    const account = mock.account;
    return {
      abortSignal: async () => ({
        error: null,
        data:
          account !== "account-a"
            ? []
            : name === "my_trybe_groups"
              ? [{ id: "private-trybe", name: "Joined Trybe" }]
              : [
                  {
                    id: "plan",
                    kind: "plan",
                    title: "My private plan",
                    starts_at: "2026-12-04T12:00:00Z",
                    status: "scheduled",
                  },
                  {
                    id: "reservation",
                    kind: "live",
                    title: "My reserved class",
                    starts_at: "2026-12-04T13:00:00Z",
                    status: "scheduled",
                  },
                  {
                    id: "partner",
                    kind: "partner_plan",
                    title: "Shared partner plan",
                    starts_at: "2026-12-04T14:00:00Z",
                    status: "scheduled",
                    owner_name: "Partner",
                  },
                  {
                    id: "cancelled",
                    kind: "live",
                    title: "Cancelled reservation",
                    starts_at: "2026-12-04T15:00:00Z",
                    status: "cancelled",
                  },
                ],
      }),
    };
  });
});
afterEach(cleanup);

function dashboard(
  accountId: string,
  follows = true,
  goals = ["Improve mobility"],
) {
  return (
    <MemberDashboard
      key={accountId}
      accountId={accountId}
      member={{
        name: "Synthetic member",
        activeDays: [],
        profile: {
          height: 0,
          weight: 0,
          goal: "",
          level: "Beginner",
          prefs: "",
          postpartum: false,
          drGap: "",
          weeksPostpartum: "",
          avatar: "",
        },
        extra: {
          ...emptyExtra,
          styles: ["Mobility"],
          goals,
          followed: follows ? [trainer, "not-an-id"] : [],
        },
      }}
    />
  );
}

it("uses a real time selection, rotates suggestions and opens the selected workout in the player", async () => {
  render(
    <QueryClientProvider client={new QueryClient()}>
      {dashboard("account-a")}
    </QueryClientProvider>,
  );
  expect(await screen.findByText("Twenty-minute mobility")).toBeInTheDocument();
  fireEvent.click(screen.getByRole("button", { name: "5 min" }));
  expect(await screen.findByText("Quick mobility")).toBeInTheDocument();
  fireEvent.click(screen.getByRole("button", { name: "Pick again" }));
  expect(screen.getByText("Quick strength")).toBeInTheDocument();
  fireEvent.click(screen.getByRole("button", { name: "Start workout" }));
  expect(screen.getByText("Now playing Quick strength")).toBeInTheDocument();
});

it("shows authorized upcoming activity and trainer updates, then clears the private data on an account switch", async () => {
  const client = new QueryClient();
  const view = (accountId: string, follows: boolean) => (
    <QueryClientProvider client={client}>
      {dashboard(accountId, follows)}
    </QueryClientProvider>
  );
  const { rerender } = render(view("account-a", true));
  expect(
    screen.getByRole("link", { name: "Progress history" }),
  ).toHaveAttribute("href", "/account#private-progress-history");
  expect(
    screen.getByRole("link", { name: "Manage goals and preferences" }),
  ).toHaveAttribute("href", "/account#fitness-goals");
  expect(
    screen.getByRole("link", { name: "Fitness calendar" }),
  ).toHaveAttribute("href", "/account#fitness-calendar");
  expect(
    await screen.findByText("Private weekday mobility goal"),
  ).toBeInTheDocument();
  expect(await screen.findByText("My private plan")).toBeInTheDocument();
  expect(screen.getByText("My reserved class")).toBeInTheDocument();
  expect(screen.getByText("Shared partner plan")).toBeInTheDocument();
  expect(screen.queryByText("Cancelled reservation")).not.toBeInTheDocument();
  expect(await screen.findByText("Private Trybe preview")).toBeInTheDocument();
  const following = within(
    screen.getByRole("region", { name: "From trainers you follow" }),
  );
  expect(await following.findByText("Followed workout")).toBeInTheDocument();
  expect(following.getByText("Followed program")).toBeInTheDocument();
  expect(following.getByText("Followed live class")).toBeInTheDocument();
  expect(mock.reads).toEqual(
    expect.arrayContaining([
      expect.objectContaining({
        table: "trybe_memberships",
        filters: expect.arrayContaining([["eq", "user_id", "account-a"]]),
      }),
      expect.objectContaining({
        table: "posts",
        filters: expect.arrayContaining([["in", "trybe", ["private-trybe"]]]),
      }),
      expect.objectContaining({
        table: "member_fitness_goals",
        filters: expect.arrayContaining([
          ["eq", "user_id", "account-a"],
          ["eq", "completed", false],
        ]),
      }),
      expect.objectContaining({
        table: "discoverable_programs",
        filters: expect.arrayContaining([["in", "trainer_id", [trainer]]]),
      }),
    ]),
  );
  mock.account = "account-b";
  rerender(view("account-b", false));
  expect(screen.queryByText("My private plan")).not.toBeInTheDocument();
  expect(
    screen.queryByText("Private weekday mobility goal"),
  ).not.toBeInTheDocument();
  expect(screen.queryByText("Private Trybe preview")).not.toBeInTheDocument();
  expect(screen.queryByText("Followed program")).not.toBeInTheDocument();
  expect(
    await screen.findByText("No upcoming reservations."),
  ).toBeInTheDocument();
});

it("suggests matching free public programs without sending member goals and clears them on account switch", async () => {
  const client = new QueryClient();
  const view = (account: string, goals: string[]) => (
    <QueryClientProvider client={client}>
      {dashboard(account, false, goals)}
    </QueryClientProvider>
  );
  const { rerender } = render(view("account-a", ["Build strength"]));
  const suggestions = within(
    screen.getByRole("region", { name: "Program suggestions" }),
  );
  expect(
    await suggestions.findByRole("link", { name: "Strength plan" }),
  ).toBeInTheDocument();
  expect(suggestions.queryByText("Endurance plan")).not.toBeInTheDocument();
  expect(
    mock.reads.find(({ table }) => table === "discoverable_programs")?.filters,
  ).toEqual([
    ["eq", "builder_version", 2],
    ["eq", "published", true],
    ["eq", "summary->>mode", "free"],
  ]);
  rerender(view("account-b", []));
  expect(screen.queryByText("Strength plan")).not.toBeInTheDocument();
  expect(screen.getByText(/Choose a workout focus/)).toBeInTheDocument();
});
