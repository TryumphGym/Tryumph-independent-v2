import { fireEvent, render, screen } from "@testing-library/react";
import { expect, it, vi } from "vitest";
import { HQNavigation, hqSearch, hqTargetSearch } from "./HQNavigation";

it("accepts only known section destinations and scopes review links to their tab", () => {
  expect(
    hqSearch.parse({
      section: "bogus",
      destination: "https://example.invalid",
    }),
  ).toEqual({ section: "overview", destination: undefined });
  expect(
    hqSearch.parse({ section: "growth", destination: "hq-certifications" }),
  ).toEqual({ section: "growth", destination: undefined });
  expect(hqSearch.parse(hqTargetSearch("hq-certifications"))).toEqual({
    section: "reviews",
    destination: "hq-certifications",
  });
  expect(hqTargetSearch("constructor")).toBeNull();
});

it("uses the same section selection and active state in desktop and compact navigation", () => {
  const onSelect = vi.fn();
  render(
    <HQNavigation active="safety" onSelect={onSelect}>
      Content
    </HQNavigation>,
  );
  expect(
    screen.getByRole("button", { name: "Safety & moderation" }),
  ).toHaveAttribute("aria-current", "page");
  expect(screen.getByLabelText("HQ section")).toHaveValue("safety");
  fireEvent.click(screen.getByRole("button", { name: "Overview" }));
  fireEvent.change(screen.getByLabelText("HQ section"), {
    target: { value: "operations" },
  });
  expect(onSelect.mock.calls).toEqual([["overview"], ["operations"]]);
});


it("moves desktop focus to the heading and keeps compact keyboard focus on the selector", () => {
  const select = vi.fn();
  const view = render(<HQNavigation active="overview" onSelect={select}>Content</HQNavigation>);
  fireEvent.click(screen.getByRole("button",{name:"Approvals"}));
  expect(select).toHaveBeenLastCalledWith("reviews");
  view.rerender(<HQNavigation active="reviews" onSelect={select}>Content</HQNavigation>);
  expect(screen.getByRole("heading",{name:"Approvals"})).toHaveFocus();
  const compact = screen.getByLabelText("HQ section");
  compact.focus();
  fireEvent.change(compact, {target:{value:"safety"}});
  view.rerender(<HQNavigation active="safety" onSelect={select}>Content</HQNavigation>);
  expect(compact).toHaveFocus();
  expect(screen.getByRole("heading",{name:"Safety & moderation"})).toHaveAttribute("aria-live", "polite");
});
