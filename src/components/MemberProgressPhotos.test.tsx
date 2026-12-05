import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { fireEvent, render, screen } from "@testing-library/react";
import { expect, it, vi } from "vitest";
import { MemberProgressPhotos } from "./MemberProgressPhotos";

const photos = vi.hoisted(() => ({
  listProgressPhotos: vi.fn(),
  readProgressPhoto: vi.fn(),
  saveProgressPhoto: vi.fn(),
  deleteProgressPhoto: vi.fn(),
}));
vi.mock("@/lib/member-progress-photos.functions", () => photos);

it("uses the current identity to check the gate and exposes no photo actions while disabled", async () => {
  photos.listProgressPhotos.mockResolvedValue({ enabled: false, photos: [] });
  const client = new QueryClient();
  const view = (userId: string) => (
    <QueryClientProvider client={client}>
      <MemberProgressPhotos key={userId} userId={userId} />
    </QueryClientProvider>
  );
  const result = render(view("first"));
  expect(photos.listProgressPhotos).not.toHaveBeenCalled();
  const open = () => {
    const details = screen
      .getByText("Private progress photos")
      .closest("details")!;
    details.open = true;
    fireEvent(details, new Event("toggle"));
  };
  open();
  await screen.findByText("Private photo uploads are currently unavailable.");
  expect(photos.listProgressPhotos).toHaveBeenCalledWith(
    expect.objectContaining({ data: { owner: "first" } }),
  );
  expect(
    screen.queryByRole("button", { name: "Save private photo" }),
  ).not.toBeInTheDocument();
  expect(screen.queryByRole("img")).not.toBeInTheDocument();
  result.rerender(view("second"));
  expect(
    screen.queryByText("Private photo uploads are currently unavailable."),
  ).not.toBeInTheDocument();
  open();
  await screen.findByText("Private photo uploads are currently unavailable.");
  expect(photos.listProgressPhotos).toHaveBeenLastCalledWith(
    expect.objectContaining({ data: { owner: "second" } }),
  );
  expect(photos.readProgressPhoto).not.toHaveBeenCalled();
  expect(photos.saveProgressPhoto).not.toHaveBeenCalled();
  expect(photos.deleteProgressPhoto).not.toHaveBeenCalled();
  result.unmount();
  client.clear();
});
