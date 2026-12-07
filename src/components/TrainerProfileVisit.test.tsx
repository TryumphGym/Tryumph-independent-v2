import { StrictMode } from "react";
import { act, render } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";
import { TrainerProfileVisit } from "./TrainerProfileVisit";

const client = vi.hoisted(() => ({ rpc: vi.fn() }));
vi.mock("@/integrations/supabase/client", () => ({ supabase: client }));

afterEach(() => {
  vi.restoreAllMocks();
  client.rpc.mockReset();
});

it("counts one visible visit for a mounted profile, including under Strict Mode", () => {
  const visibility = vi.spyOn(document, "visibilityState", "get");
  visibility.mockReturnValue("hidden");
  client.rpc.mockResolvedValue({ error: null });
  const visit = (id: string) => (
    <StrictMode>
      <TrainerProfileVisit trainerId={id} />
    </StrictMode>
  );
  const view = render(visit("first"));
  expect(client.rpc).not.toHaveBeenCalled();

  visibility.mockReturnValue("visible");
  act(() => document.dispatchEvent(new Event("visibilitychange")));
  expect(client.rpc).toHaveBeenCalledExactlyOnceWith(
    "record_trainer_profile_visit",
    { p_trainer: "first" },
  );
  act(() => document.dispatchEvent(new Event("visibilitychange")));
  view.rerender(visit("first"));
  expect(client.rpc).toHaveBeenCalledTimes(1);

  view.rerender(visit("second"));
  expect(client.rpc).toHaveBeenLastCalledWith("record_trainer_profile_visit", {
    p_trainer: "second",
  });
  view.unmount();
  act(() => document.dispatchEvent(new Event("visibilitychange")));
  expect(client.rpc).toHaveBeenCalledTimes(2);
});
