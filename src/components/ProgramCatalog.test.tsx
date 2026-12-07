// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";
import { ProgramCatalog } from "./ProgramCatalog";

const fixture = vi.hoisted(() => ({
  userId: "member-a",
  deferred: new Promise<never>(() => {}),
  failCatalog: false,
}));

vi.mock("@tanstack/react-router", () => ({
  Link: ({ children }: { children: React.ReactNode }) => <a>{children}</a>,
}));
vi.mock("./TrainerDiscoveryFilter", () => ({ TrainerDiscoveryFilter: ({value,onChange}:{value:string;onChange:(id:string)=>void}) => <label>Trainer<select value={value} onChange={e=>onChange(e.target.value)}><option value="">All trainers</option><option value="fixture-trainer">Fixture trainer</option></select></label> }));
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
        range: () => query,
        contains: () => query,
        ilike: () => query,
        then: (
          resolve: (value: { data: unknown[]; error: Error | null }) => void,
        ) => {
          if (table === "program_member_enrollments" && account === "member-b")
            return fixture.deferred.then(resolve);
          return Promise.resolve({
            data:
              table === "program_member_enrollments"
                ? [{ program_id: "private-program" }]
                : [],
            error:
              table === "discoverable_programs" && fixture.failCatalog
                ? new Error("Unavailable")
                : null,
          }).then(resolve);
        },
        in: () =>
          Promise.resolve({
            data: [
              {
                id: "private-program",
                title: "Member A private enrollment",
                summary: { mode: "free" },
              },
            ],
            error: null,
          }),
      };
      return query;
    },
  },
}));
afterEach(() => {
  cleanup();
  fixture.userId = "member-a";
  fixture.failCatalog = false;
});

it("hides an old program library while the replacement account is loading", async () => {
  const rendered = render(<ProgramCatalog />);
  await screen.findByRole("heading", { name: "Member A private enrollment" });

  fixture.userId = "member-b";
  rendered.rerender(<ProgramCatalog />);
  expect(
    screen.queryByRole("heading", { name: "Member A private enrollment" }),
  ).toBeNull();
  expect(screen.getByText("Loading your programs…")).toBeTruthy();
});

it("clears program filters and can recover from a catalog error", async () => {
  fixture.failCatalog = true;
  render(<ProgramCatalog />);
  await screen.findByText("Programs are unavailable right now.");
  fixture.failCatalog = false;
  fireEvent.click(screen.getByRole("button", { name: "Retry programs" }));
  await screen.findByText("No published programs match these filters yet.");

  const search = screen.getByRole("searchbox", {
    name: "Search programs",
  }) as HTMLInputElement;
  fireEvent.click(screen.getByText("More program filters"));
  const access = screen.getByRole("combobox", {
    name: "Access",
  }) as HTMLSelectElement;
  const category = screen.getByRole("combobox", {
    name: "Category",
  }) as HTMLSelectElement;
  fireEvent.change(search, { target: { value: "Strength" } });
  fireEvent.change(access, { target: { value: "free" } });
  fireEvent.change(category, { target: { value: "Strength" } });
  fireEvent.click(
    screen.getByRole("button", { name: "Clear program filters" }),
  );
  expect([search.value, access.value, category.value]).toEqual([
    "",
    "all",
    "all",
  ]);
  await screen.findByText("No published programs match these filters yet.");
});
