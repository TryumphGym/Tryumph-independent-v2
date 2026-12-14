// @vitest-environment jsdom

import { act, cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { StoreProvider, useStore } from "./store";

const mock = vi.hoisted(() => ({
  getSession: vi.fn(),
  change: null as null | ((event: string, session: { user: { id: string; is_anonymous?: boolean } } | null) => void),
  profile: vi.fn(),
  rpc: vi.fn(async () => ({ data: [], error: null })),
  report: vi.fn(),
}));

vi.mock("@/integrations/supabase/client", () => ({
  supabase: {
    auth: {
      getSession: mock.getSession,
      onAuthStateChange: (callback: typeof mock.change) => {
        mock.change = callback;
        return { data: { subscription: { unsubscribe: vi.fn() } } };
      },
    },
    from: () => ({ select: () => ({ eq: (_column: string, id: string) => ({
      maybeSingle: () => mock.profile(id),
    }) }) }),
    rpc: mock.rpc,
  },
}));
vi.mock("./runtime-reporting", () => ({ reportRuntimeError: mock.report }));
vi.mock("./live-booking.functions", () => ({ saveLiveClassReservation: vi.fn() }));

function deferred<T>() {
  let resolve!: (value: T) => void;
  const promise = new Promise<T>((done) => { resolve = done; });
  return { promise, resolve };
}

function profile(id: string, name: string) {
  return { data: { id, name, role: "member" }, error: null };
}

function StateProbe() {
  const { s, profileStatus, retryProfile } = useStore();
  return <>
    <output aria-label="Profile status">{profileStatus}</output>
    <output aria-label="Profile owner">{s.accountId ?? "none"}</output>
    {s.signedIn && <span>{s.name}</span>}
    <button onClick={retryProfile}>Retry profile</button>
  </>;
}

function switchTo(id: string | null, anonymous = false) {
  act(() => mock.change?.(id ? "SIGNED_IN" : "SIGNED_OUT",
    id ? { user: { id, is_anonymous: anonymous } } : null));
}

beforeEach(() => {
  mock.profile.mockReset();
  mock.report.mockClear();
  mock.getSession.mockResolvedValue({ data: { session: null } });
  localStorage.clear();
});
afterEach(cleanup);

describe("private account profile state", () => {
  it("removes the previous account immediately and retries only the current owner", async () => {
    const next = deferred<ReturnType<typeof profile>>();
    mock.profile.mockResolvedValueOnce(profile("a", "Member A"));
    mock.profile.mockReturnValueOnce(next.promise);
    mock.profile.mockResolvedValueOnce(profile("b", "Member B"));
    render(<StoreProvider><StateProbe /></StoreProvider>);
    switchTo("a");
    await screen.findByText("Member A");

    switchTo("b");
    expect(screen.queryByText("Member A")).toBeNull();
    expect(screen.getByLabelText("Profile status").textContent).toBe("loading");
    expect(screen.getByLabelText("Profile owner").textContent).toBe("none");

    await act(async () => next.resolve(profile("a", "Wrong owner")));
    expect(screen.getByLabelText("Profile status").textContent).toBe("error");
    expect(screen.queryByText("Wrong owner")).toBeNull();

    fireEvent.click(screen.getByRole("button", { name: "Retry profile" }));
    await screen.findByText("Member B");
    expect(mock.profile.mock.calls).toEqual([["a"], ["b"], ["b"]]);
    expect(localStorage.getItem("tryumph-state-v1") ?? "").not.toMatch(/Member [AB]/);
  });

  it("ignores delayed reads and initial sessions after the Auth listener reports a newer identity", async () => {
    const initial = deferred<{ data: { session: { user: { id: string } } } }>();
    const oldProfile = deferred<ReturnType<typeof profile>>();
    mock.getSession.mockReturnValueOnce(initial.promise);
    mock.profile.mockReturnValueOnce(oldProfile.promise);
    mock.profile.mockResolvedValueOnce(profile("b", "Member B"));
    localStorage.setItem("tryumph-state-v1", JSON.stringify({ signedIn: true, name: "Legacy private profile" }));
    render(<StoreProvider><StateProbe /></StoreProvider>);
    expect(screen.queryByText("Legacy private profile")).toBeNull();
    expect(localStorage.getItem("tryumph-state-v1") ?? "").not.toContain("Legacy private profile");

    switchTo("a");
    switchTo("b");
    await screen.findByText("Member B");
    await act(async () => {
      initial.resolve({ data: { session: { user: { id: "a" } } } });
      oldProfile.resolve(profile("a", "Member A"));
    });
    expect(screen.queryByText("Member A")).toBeNull();
    expect(screen.getByLabelText("Profile owner").textContent).toBe("b");

    switchTo("anonymous", true);
    await waitFor(() => expect(screen.getByLabelText("Profile status").textContent).toBe("idle"));
    expect(screen.queryByText("Member B")).toBeNull();
    expect(mock.profile.mock.calls).toEqual([["a"], ["b"]]);
  });
});
