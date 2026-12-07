// @vitest-environment jsdom
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";

const fixtures = vi.hoisted(() => ({ rpc: vi.fn() }));
vi.mock("@/integrations/supabase/client", () => ({ supabase: { rpc: fixtures.rpc } }));
import { MemberMatchingPreferences } from "./MemberMatchingPreferences";

afterEach(cleanup);

it("allows optional private preferences and explicit removal", async () => {
  fixtures.rpc.mockReset();
  fixtures.rpc.mockImplementation((method: string) =>
    method === "read_member_matching_preferences"
      ? { abortSignal: async () => ({ data: {}, error: null }) }
      : Promise.resolve({ error: null }),
  );
  render(<QueryClientProvider client={new QueryClient()}>
    <MemberMatchingPreferences userId="member-a" />
  </QueryClientProvider>);
  const interest = await screen.findByLabelText("Fitness interests (optional)");
  fireEvent.change(interest, { target: { value: "Walking" } });
  fireEvent.click(screen.getByRole("button", { name: "Save private preferences" }));
  await screen.findByText("Preferences saved privately.");
  expect(fixtures.rpc).toHaveBeenCalledWith("save_member_matching_preferences", {
    p_owner:"member-a",p_preferences: { fitness_interests: "Walking" },
  });
  fireEvent.click(screen.getByRole("button", { name: "Remove all preferences" }));
  await screen.findByText("Preferences removed.");
  expect(fixtures.rpc).toHaveBeenCalledWith("save_member_matching_preferences", { p_owner:"member-a",p_preferences: {} });
  await waitFor(() => expect(interest).toHaveValue(""));
});
