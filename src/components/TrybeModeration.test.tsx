import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import {
  cleanup,
  fireEvent,
  render,
  screen,
  waitFor,
} from "@testing-library/react";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { TrybeModeration } from "./TrybeModeration";

const backend = vi.hoisted(() => ({ rpc: vi.fn() }));
vi.mock("@/integrations/supabase/client", () => ({
  supabase: { rpc: backend.rpc },
}));

beforeEach(() => {
  backend.rpc.mockReset();
});
afterEach(cleanup);

function renderModeration(callback = vi.fn()) {
  render(
    <QueryClientProvider client={new QueryClient()}>
      <TrybeModeration
        trybe="owner-group"
        viewer="synthetic-owner"
        onRestored={callback}
      />
    </QueryClientProvider>,
  );
  fireEvent.click(screen.getByText("Hidden posts", { selector: "summary" }));
  return callback;
}

function mockHiddenLists(shouldFail: boolean) {
  let restored = false;
  backend.rpc.mockImplementation((name: string) => {
    if (name === "list_my_hidden_trybe_posts")
      return {
        abortSignal: async () => ({
          data: restored
            ? []
            : [
                {
                  id: "hidden-post",
                  author_name: "Synthetic member",
                  hidden_at: "2026-12-04T18:42:00Z",
                },
              ],
          error: null,
        }),
      };
    if (shouldFail)
      return Promise.resolve({ error: new Error("Administrator review") });
    restored = true;
    return Promise.resolve({ error: null });
  });
}

it("restores the selected owner-held post and refreshes normal feed and hidden queue", async () => {
  mockHiddenLists(false);
  const restored = renderModeration();
  fireEvent.click(
    await screen.findByRole("button", {
      name: /restore post by synthetic member/i,
    }),
  );
  expect(await screen.findByText("Post restored.")).toBeInTheDocument();
  expect(backend.rpc).toHaveBeenCalledWith("list_my_hidden_trybe_posts", {
    p_trybe: "owner-group",
  });
  expect(backend.rpc).toHaveBeenCalledWith("moderate_trybe_post", {
    p_post_id: "hidden-post",
    p_action: "hide",
    p_value: false,
  });
  expect(restored).toHaveBeenCalledOnce();
  expect(
    screen.getByText("You have no hidden posts in this Trybe."),
  ).toBeInTheDocument();
});

it("reports a rejected restore without claiming success or changing the normal feed", async () => {
  mockHiddenLists(true);
  const restored = renderModeration();
  fireEvent.click(
    await screen.findByRole("button", {
      name: /restore post by synthetic member/i,
    }),
  );
  expect(await screen.findByRole("alert")).toHaveTextContent(
    "This post could not be restored",
  );
  expect(restored).not.toHaveBeenCalled();
  await waitFor(() =>
    expect(
      screen.getByRole("button", { name: /restore post by synthetic member/i }),
    ).toBeEnabled(),
  );
});
