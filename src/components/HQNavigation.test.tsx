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
