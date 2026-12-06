// @vitest-environment jsdom
import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";
import { ProgramCatalog } from "./ProgramCatalog";

const fixture = vi.hoisted(() => ({
  userId: "member-a",
  deferred: new Promise<never>(() => {}),
}));

vi.mock("@tanstack/react-router", () => ({
  Link: ({ children }: { children: React.ReactNode }) => <a>{children}</a>,
}));
vi.mock("@/lib/community", () => ({ useUserId: () => fixture.userId }));
vi.mock("@/lib/demand", () => ({ trackDiscoveryDemand: vi.fn() }));
vi.mock("@/integrations/supabase/client", () => ({
  supabase: {
    from: (table: string) => {
      let account = "";
      const query = {
        select: () => query,
        eq: (column: string, value: string) => {
          if (column === "user_id") account = value;
          return query;
        },
        order: () => query,
        range: () => table === "program_member_enrollments" && account === "member-b"
          ? fixture.deferred
          : Promise.resolve({
              data: table === "program_member_enrollments" ? [{ program_id: "private-program" }] : [],
              error: null,
            }),
        in: () => Promise.resolve({
          data: [{ id: "private-program", title: "Member A private enrollment", summary: { mode: "free" } }],
          error: null,
        }),
      };
      return query;
    },
  },
}));
afterEach(cleanup);

it("hides an old program library while the replacement account is loading", async () => {
  const rendered = render(<ProgramCatalog />);
  await screen.findByRole("heading", { name: "Member A private enrollment" });

  fixture.userId = "member-b";
  rendered.rerender(<ProgramCatalog />);
  expect(screen.queryByRole("heading", { name: "Member A private enrollment" })).toBeNull();
  expect(screen.getByText("Loading your programs…")).toBeTruthy();
});
