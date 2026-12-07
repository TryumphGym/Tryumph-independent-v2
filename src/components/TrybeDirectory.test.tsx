// @vitest-environment jsdom
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";
import type { ReactNode } from "react";
import { TrybeDirectory } from "./TrybeGroups";

const mock = vi.hoisted(() => ({ from: vi.fn() }));
vi.mock("@/integrations/supabase/client", () => ({ supabase: mock }));
vi.mock("@tanstack/react-router", () => ({
  Link: ({ children }: { children: ReactNode }) => <a>{children}</a>,
}));

afterEach(() => { cleanup(); vi.resetAllMocks(); });

it("scopes discovery by viewer, filters before paging, and resets individual filters and account state", async () => {
  const requests: unknown[][][] = [];
  let switched = false;
  mock.from.mockImplementation(() => {
    const calls: unknown[][] = [];
    requests.push(calls);
    const q = {
      select: (...args: unknown[]) => { calls.push(["select", ...args]); return q; },
      eq: (...args: unknown[]) => { calls.push(["eq", ...args]); return q; },
      in: (...args: unknown[]) => { calls.push(["in", ...args]); return q; },
      order: (...args: unknown[]) => { calls.push(["order", ...args]); return q; },
      range: (...args: unknown[]) => { calls.push(["range", ...args]); return q; },
      ilike: (...args: unknown[]) => { calls.push(["ilike", ...args]); return q; },
      abortSignal: async () => ({
        data: switched ? [] : Array.from({ length: 21 }, (_, i) => ({
          id: String(i), name: "Synthetic group " + i, admission_mode: "public",
        })),
        error: null,
      }),
    };
    return q;
  });
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  const view = (accountId: string) => (
    <QueryClientProvider client={client}><TrybeDirectory accountId={accountId} /></QueryClientProvider>
  );
  const rendered = render(view("viewer-a"));
  try {
    await screen.findByText("Synthetic group 0");
    expect(screen.queryByText("Synthetic group 20")).toBeNull();
    expect(requests.at(-1)).toContainEqual(["in", "admission_mode", ["public", "approval"]]);
    fireEvent.click(screen.getByRole("button", { name: "Next" }));
    await waitFor(() => expect(requests.at(-1)).toContainEqual(["range", 20, 40]));
    fireEvent.change(screen.getByLabelText("Search member Trybes"), { target: { value: "walk" } });
    fireEvent.click(screen.getByRole("button", { name: "Approval required" }));
    fireEvent.change(screen.getByLabelText("Sort by name"), { target: { value: "reverse" } });
    await waitFor(() => {
      expect(requests.at(-1)).toContainEqual(["range", 0, 20]);
      expect(requests.at(-1)).toContainEqual(["ilike", "name", "%walk%"]);
      expect(requests.at(-1)).toContainEqual(["eq", "admission_mode", "approval"]);
      expect(requests.at(-1)).toContainEqual(["order", "name", { ascending: false }]);
    });
    fireEvent.click(screen.getByRole("button", { name: "Remove Search: walk filter" }));
    expect(screen.getByLabelText("Search member Trybes")).toHaveValue("");
    expect(screen.getByRole("button", { name: "Approval required" })).toHaveAttribute("aria-pressed", "true");
    fireEvent.click(screen.getByRole("button", { name: "Clear Trybe filters" }));
    expect(screen.getByRole("button", { name: "All" })).toHaveAttribute("aria-pressed", "true");
    expect(screen.getByLabelText("Sort by name")).toHaveValue("name");
    switched = true;
    rendered.rerender(view("viewer-b"));
    expect(screen.queryByText("Synthetic group 0")).toBeNull();
    await screen.findByText(/No discoverable member Trybes match these filters/);
    expect(client.getQueryData(["trybe-directory", "viewer-b", "", "all", "name", 0])).toEqual([]);
  } finally {
    rendered.unmount();
    client.clear();
  }
});
