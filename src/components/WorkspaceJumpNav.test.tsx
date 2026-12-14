import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, expect, it } from "vitest";
import { WorkspaceJumpNav } from "./WorkspaceJumpNav";

afterEach(cleanup);

it("uses labeled anchors to open a collapsed settings section and focus ordinary report destinations", () => {
  render(<>
    <WorkspaceJumpNav label="Jump to a section" targets={[
      ["settings", "Settings"], ["summary", "Summary report"],
    ]} />
    <details id="settings" tabIndex={-1}><summary>Account settings</summary><p>Preferences</p></details>
    <div id="summary" tabIndex={-1}>Report body</div>
  </>);
  fireEvent.click(screen.getByText("Jump to a section"));
  const settings = screen.getByRole("link", { name: "Settings" });
  expect(settings).toHaveAttribute("href", "#settings");
  fireEvent.click(settings);
  const target = screen.getByText("Account settings").closest("details");
  expect(target).toHaveAttribute("open");
  expect(target).toHaveFocus();
  fireEvent.click(screen.getByRole("link", { name: "Summary report" }));
  expect(screen.getByText("Report body")).toHaveFocus();
});
