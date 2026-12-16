import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";
import { AdminAnnouncements } from "./AdminAnnouncements";

const fixture = vi.hoisted(() => ({ getUser: vi.fn(), rpc: vi.fn() }));
vi.mock("@/integrations/supabase/client", () => ({ supabase: {
  auth: { getUser: fixture.getUser },
  rpc: fixture.rpc,
} }));
afterEach(() => { cleanup(); vi.resetAllMocks(); });

it("locks publication to the active account and keeps the same audience and draft when the response is unconfirmed", async () => {
  fixture.getUser.mockResolvedValueOnce({ data: { user: { id: "other" } }, error: null })
    .mockResolvedValue({ data: { user: { id: "admin" } }, error: null });
  fixture.rpc.mockRejectedValue(new Error("response lost"));
  render(<AdminAnnouncements owner="admin" />);
  const audience = screen.getByLabelText("Audience");
  const message = screen.getByRole("textbox", { name: "Announcement" });
  const submit = screen.getByRole("button", { name: "Publish official announcement" });
  fireEvent.change(audience, { target: { value: "trainers" } });
  fireEvent.change(message, { target: { value: "Synthetic update" } });
  fireEvent.click(submit);
  await screen.findByRole("alert");
  expect(fixture.rpc).not.toHaveBeenCalled();
  fireEvent.click(submit);
  fireEvent.click(submit);
  await waitFor(() => expect(fixture.rpc).toHaveBeenCalledExactlyOnceWith(
    "publish_targeted_announcement", { p_body: "Synthetic update", p_audience: "trainers" },
  ));
  expect(await screen.findByRole("alert")).toHaveTextContent("Publication could not be confirmed");
  expect(audience).toHaveValue("trainers");
  expect(message).toHaveValue("Synthetic update");
});
