import { act, cleanup, renderHook } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";
import { useUserId } from "./community";

type Session = { user: { id: string; is_anonymous?: boolean } } | null;
const auth = vi.hoisted(() => ({
  getSession: vi.fn(),
  change: null as null | ((event: string, session: Session) => void),
}));
vi.mock("@/integrations/supabase/client", () => ({
  supabase: {
    auth: {
      getSession: auth.getSession,
      onAuthStateChange: (callback: typeof auth.change) => {
        auth.change = callback;
        return { data: { subscription: { unsubscribe: vi.fn() } } };
      },
    },
  },
}));
afterEach(cleanup);

it("treats a signed anonymous session as a guest and ignores a stale registered session", async () => {
  let resolveInitial!: (value: unknown) => void;
  auth.getSession.mockReturnValue(new Promise((resolve) => { resolveInitial = resolve; }));
  const { result } = renderHook(useUserId);
  act(() => auth.change?.("SIGNED_IN", { user: { id: "registered" } }));
  expect(result.current).toBe("registered");

  act(() => auth.change?.("SIGNED_IN", { user: { id: "guest", is_anonymous: true } }));
  expect(result.current).toBeNull();
  await act(async () => {
    resolveInitial({ data: { session: { user: { id: "registered" } } } });
  });
  expect(result.current).toBeNull();
});
