import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";
import { PrivateVideoPreview } from "./PrivateVideoPreview";
const f = vi.hoisted(() => ({ owner:"first", open:vi.fn() }));
vi.mock("@/lib/community", () => ({ useUserId: () => f.owner }));
vi.mock("@/lib/videos.functions", () => ({ getPrivateVideoUrl: f.open }));
afterEach(() => { cleanup(); f.owner = "first"; f.open.mockReset(); });

it("removes a pending signed preview when the review identity changes", async () => {
  let resolve!: (url: string) => void;
  f.open.mockImplementation(() => new Promise<string>(done => { resolve = done; }));
  const view = render(<PrivateVideoPreview id="fixture" />);
  fireEvent.click(screen.getByRole("button", { name:"Private preview" }));
  const first = f.open.mock.calls[0]?.[0];
  expect(first?.data).toEqual({ id:"fixture", owner:"first" });
  f.owner = "second";
  view.rerender(<PrivateVideoPreview id="fixture" />);
  expect(first?.signal.aborted).toBe(true);
  await act(async () => resolve("https://iframe.mediadelivery.net/embed/1/private"));
  expect(screen.queryByTitle("Private workout review")).toBeNull();
  expect(screen.getByRole("button", {name:"Private preview"})).toBeEnabled();
});
