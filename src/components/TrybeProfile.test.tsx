import { render, screen } from "@testing-library/react";
import { expect, it, vi } from "vitest";
import { TrybeMessageBody } from "./TrybeProfile";

vi.mock("@/integrations/supabase/client", () => ({ supabase: {} }));
vi.mock("@tanstack/react-router", () => ({
  Link: ({ to, search, children }: { to: string; search: { t: string }; children: string }) =>
    <a href={`${to}?t=${search.t}`}>{children}</a>,
}));

it("links only an exact Trybe reference and renders external or modified text literally", () => {
  const view = render(<TrybeMessageBody text="/trybes?t=group-synthetic" />);
  expect(screen.getByRole("link", { name: "Open shared Trybe" })).toHaveAttribute("href", "/trybes?t=group-synthetic");
  for (const value of [
    "https://example.invalid/trybes?t=group-synthetic",
    "/trybes?t=group-synthetic&membership=approved",
    "/trybes?t=%2Faccount",
    "Please visit /trybes?t=group-synthetic",
  ]) {
    view.rerender(<TrybeMessageBody text={value} />);
    expect(screen.queryByRole("link")).not.toBeInTheDocument();
    expect(screen.getByText(value)).toBeVisible();
  }
});
