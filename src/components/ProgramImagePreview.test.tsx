// @vitest-environment jsdom
import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";
import { ProgramImagePreview } from "./ProgramImagePreview";

const f = vi.hoisted(() => ({ owner: "first", open: vi.fn() }));
vi.mock("@/lib/community", () => ({ useUserId: () => f.owner }));
vi.mock("@/lib/programs.functions", () => ({ previewProgramImage: f.open }));
afterEach(() => { cleanup(); f.owner = "first"; f.open.mockReset(); });

it("discards a delayed image when the account changes", async () => {
  let resolve!: (url: string) => void;
  f.open.mockImplementation(() => new Promise<string>(done => { resolve = done; }));
  const view = render(<ProgramImagePreview id="image-one" />);
  fireEvent.click(screen.getByRole("button", { name: "Private image preview" }));
  const first = f.open.mock.calls[0]?.[0];
  expect(first).toBeDefined();
  expect(first.data).toEqual({ id: "image-one", owner: "first" });
  f.owner = "second";
  view.rerender(<ProgramImagePreview id="image-one" />);
  expect(first.signal.aborted).toBe(true);
  await act(async () => { resolve("https://example.invalid/private-image"); });
  expect(screen.queryByAltText("Private trainer demonstration")).toBeNull();
});

it("clears an open image on selection change and supports retry and close", async () => {
  f.open.mockResolvedValueOnce("https://example.invalid/first-image")
    .mockRejectedValueOnce(new Error("offline"))
    .mockResolvedValueOnce("https://example.invalid/second-image");
  const view = render(<ProgramImagePreview id="image-one" />);
  fireEvent.click(screen.getByRole("button", { name: "Private image preview" }));
  await screen.findByAltText("Private trainer demonstration");
  view.rerender(<ProgramImagePreview id="image-two" />);
  expect(screen.queryByAltText("Private trainer demonstration")).toBeNull();
  fireEvent.click(screen.getByRole("button", { name: "Private image preview" }));
  await screen.findByRole("alert");
  fireEvent.click(screen.getByRole("button", { name: "Private image preview" }));
  await screen.findByAltText("Private trainer demonstration");
  fireEvent.click(screen.getByRole("button", { name: "Close image preview" }));
  expect(screen.queryByAltText("Private trainer demonstration")).toBeNull();
});

it("recovers from a failed image load without retaining the signed URL", async () => {
  f.open.mockResolvedValue("https://example.invalid/private-image");
  render(<ProgramImagePreview id="image-one" />);
  fireEvent.click(screen.getByRole("button", { name: "Private image preview" }));
  fireEvent.error(await screen.findByAltText("Private trainer demonstration"));
  expect(screen.queryByAltText("Private trainer demonstration")).toBeNull();
  expect(screen.getByRole("alert").textContent).toContain("Try again");
});
