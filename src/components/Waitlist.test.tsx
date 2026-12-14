// @vitest-environment jsdom
import { act, cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { Waitlist } from "./Waitlist";

const api = vi.hoisted(() => ({ insert: vi.fn(), info: vi.fn() }));
vi.mock("@/integrations/supabase/client", () => ({
  supabase: { from: () => ({ insert: api.insert }) },
}));
vi.mock("sonner", () => ({ toast: { info: api.info } }));
beforeEach(() => {
  api.insert.mockReset();
  api.info.mockReset();
  // Radix measures its hidden native checkbox; jsdom has no layout observer.
  vi.stubGlobal("ResizeObserver", class {
    observe() {}
    unobserve() {}
    disconnect() {}
  });
});
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

function fillEmail() {
  fireEvent.change(screen.getByLabelText("Email"), { target: { value: "MEMBER@example.invalid" } });
  const form = screen.getByRole("button", { name: "Join waitlist" }).closest("form");
  if (!form) throw new Error("Missing waitlist form");
  return form;
}

it("normalizes email and prevents duplicate in-flight requests without opting in by default", async () => {
  let finish!: (result: { error: null }) => void;
  api.insert.mockReturnValue(new Promise(resolve => { finish = resolve; }));
  render(<Waitlist />);
  const form = fillEmail();
  fireEvent.submit(form);
  fireEvent.submit(form);
  expect(api.insert).toHaveBeenCalledTimes(1);
  expect(api.insert).toHaveBeenCalledWith({
    email: "member@example.invalid", role: "parent", heard_from: null,
    live_class_interest: null, notify_new_coaches: false,
  });
  expect(form.getAttribute("aria-busy")).toBe("true");
  await act(async () => { finish({ error: null }); });
  expect(screen.getByRole("status").textContent).toContain("You're on the list!");
});

it("keeps the draft and notification choice when a request fails and can be retried", async () => {
  api.insert.mockRejectedValueOnce(new Error("Network unavailable")).mockResolvedValueOnce({ error: null });
  render(<Waitlist />);
  const form = fillEmail();
  fireEvent.click(screen.getByRole("checkbox", { name: "Email me when a new coach joins Tryumph." }));
  fireEvent.submit(form);
  expect((await screen.findByRole("alert")).textContent).toContain("please try again");
  expect((screen.getByLabelText("Email") as HTMLInputElement).value).toBe("MEMBER@example.invalid");
  fireEvent.submit(form);
  await waitFor(() => expect(screen.getByRole("status").textContent).toContain("You're on the list!"));
  expect(api.insert).toHaveBeenCalledTimes(2);
  expect(api.insert.mock.calls[1]?.[0]?.notify_new_coaches).toBe(true);
});
