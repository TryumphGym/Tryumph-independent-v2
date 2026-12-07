import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import {
  act,
  cleanup,
  fireEvent,
  render,
  screen,
  within,
} from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";
import { MemberProgressPhotos } from "./MemberProgressPhotos";

const photos = vi.hoisted(() => ({
  listProgressPhotos: vi.fn(),
  readProgressPhoto: vi.fn(),
  saveProgressPhoto: vi.fn(),
  deleteProgressPhoto: vi.fn(),
  readProgressPhotoAnnotation:vi.fn(),
  saveProgressPhotoAnnotation:vi.fn(),
}));
vi.mock("@/lib/member-progress-photos.functions", () => photos);
afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
  vi.resetAllMocks();
});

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

const older = {
  id: "11111111-1111-4111-8111-111111111111",
  takenOn: "2026-09-10",
  angle: "side",
} as const;
const newer = {
  // A retry may reuse an ID on a different date. The storage key differs.
  id: older.id,
  takenOn: "2026-10-22",
  angle: "side",
} as const;

function toggleGallery(open: boolean) {
  const details = screen
    .getByText("Private progress photos")
    .closest("details")!;
  details.open = open;
  fireEvent(details, new Event("toggle"));
}
function choosePair() {
  const first = screen.getByLabelText<HTMLSelectElement>("First photo");
  const second = screen.getByLabelText<HTMLSelectElement>("Second photo");
  fireEvent.change(first, { target: { value: first.options[1]!.value } });
  fireEvent.change(second, { target: { value: second.options[2]!.value } });
}
function galleryView(owner: string) {
  const client = new QueryClient();
  const result = render(
    <QueryClientProvider client={client}>
      <MemberProgressPhotos userId={owner} />
    </QueryClientProvider>,
  );
  toggleGallery(true);
  return { client, result };
}

it("fetches the selected photos only on explicit comparison and removes the comparison on deletion", async () => {
  photos.listProgressPhotos.mockResolvedValue({
    enabled: true,
    photos: [older, newer],
  });
  photos.readProgressPhoto.mockResolvedValue("QUJD");
  photos.deleteProgressPhoto.mockImplementation(async () => {
    photos.listProgressPhotos.mockResolvedValue({
      enabled: true,
      photos: [newer],
    });
  });
  const confirm = vi.spyOn(window, "confirm").mockReturnValue(true);
  const { client, result } = galleryView("owner");
  const button = await screen.findByRole("button", {
    name: "Compare selected photos",
  });
  expect(button).toBeDisabled();
  choosePair();
  expect(photos.readProgressPhoto).not.toHaveBeenCalled();
  fireEvent.click(button);

  const comparison = within(
    screen.getByRole("region", { name: "Compare private photos" }),
  );
  const left = await comparison.findByRole("img", {
    name: "Private side progress photo from 2026-09-10",
  });
  expect(left).toHaveAttribute("src", "data:image/webp;base64,QUJD");
  expect(
    comparison.getByRole("img", {
      name: "Private side progress photo from 2026-10-22",
    }),
  ).toBeInTheDocument();
  expect(photos.readProgressPhoto).toHaveBeenNthCalledWith(
    1,
    expect.objectContaining({ data: { ...older, owner: "owner" } }),
  );
  expect(photos.readProgressPhoto).toHaveBeenNthCalledWith(
    2,
    expect.objectContaining({ data: { ...newer, owner: "owner" } }),
  );

  fireEvent.click(screen.getAllByRole("button", { name: "Delete photo" })[0]!);
  expect(photos.deleteProgressPhoto).toHaveBeenCalledWith({
    data: { ...older, owner: "owner" },
  });
  expect(screen.queryByRole("img")).not.toBeInTheDocument();
  expect(await screen.findByText("Photo deleted.")).toBeInTheDocument();
  confirm.mockRestore();
  result.unmount();
  client.clear();
});

it("discards comparison responses that arrive after closing the private gallery", async () => {
  photos.listProgressPhotos.mockResolvedValue({
    enabled: true,
    photos: [older, newer],
  });
  const resolveReads: ((bytes: string) => void)[] = [];
  const signals: AbortSignal[] = [];
  photos.readProgressPhoto.mockImplementation(
    ({ signal }: { signal: AbortSignal }) => {
      signals.push(signal);
      return new Promise<string>((resolve) => resolveReads.push(resolve));
    },
  );
  const { client, result } = galleryView("owner");
  const button = await screen.findByRole("button", {
    name: "Compare selected photos",
  });
  choosePair();
  fireEvent.click(button);
  expect(resolveReads).toHaveLength(2);
  toggleGallery(false);
  expect(signals.every((signal) => signal.aborted)).toBe(true);
  await act(async () => resolveReads.forEach((resolve) => resolve("QUJD")));
  toggleGallery(true);
  expect(
    await screen.findByRole("button", { name: "Compare selected photos" }),
  ).toBeDisabled();
  expect(screen.queryByRole("img")).not.toBeInTheDocument();
  result.unmount();
  client.clear();
});


it("does not report deletion success when the refreshed private list still includes that photo",async()=>{
  photos.listProgressPhotos.mockResolvedValue({enabled:true,photos:[older]});
  photos.deleteProgressPhoto.mockResolvedValue(true);
  vi.spyOn(window,"confirm").mockReturnValue(true);
  const {client,result}=galleryView("owner");
  fireEvent.click(await screen.findByRole("button",{name:"Delete photo"}));
  expect(await screen.findByRole("alert")).toHaveTextContent("Could not confirm the photo operation");
  expect(screen.queryByText("Photo deleted.")).not.toBeInTheDocument();
  result.unmount();client.clear();
});

it("loads and saves notes only on explicit action and clears them on account changes",async()=>{
 photos.listProgressPhotos.mockResolvedValue({enabled:true,photos:[older]});
 photos.readProgressPhotoAnnotation.mockResolvedValue({note:"Private synthetic note",measurement:null});
 photos.saveProgressPhotoAnnotation.mockResolvedValue(true);
 const {client,result}=galleryView("owner");
 fireEvent.click(await screen.findByRole("button",{name:"Private notes and measurement"}));
 const note=await screen.findByLabelText("Private photo notes");
 expect(note).toHaveValue("Private synthetic note");
 fireEvent.change(note,{target:{value:"Updated note"}});
 fireEvent.change(screen.getByLabelText("Measurement type"),{target:{value:"waist_cm"}});
 fireEvent.change(screen.getByLabelText("Measurement value"),{target:{value:"81.25"}});
 fireEvent.click(screen.getByRole("button",{name:"Save private notes"}));
 expect(await screen.findByText("Private notes saved.")).toBeInTheDocument();
 expect(photos.saveProgressPhotoAnnotation).toHaveBeenCalledWith({data:{owner:"owner",...older,annotation:{note:"Updated note",measurement:{kind:"waist_cm",value:81.25}}}});
 result.rerender(<QueryClientProvider client={client}><MemberProgressPhotos userId="other"/></QueryClientProvider>);
 expect(screen.queryByLabelText("Private photo notes")).not.toBeInTheDocument();
 result.unmount();client.clear();
});
