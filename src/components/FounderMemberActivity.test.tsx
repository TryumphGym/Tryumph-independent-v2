import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { FounderMemberActivity } from "./FounderMemberActivity";

const emptyActivity = {
  registeredMembers: 20,
  dailyActiveMembers: 0,
  weeklyActiveMembers: 0,
  monthlyActiveMembers: 0,
  cohortStart: "2030-06-07",
  cohortEnd: "2030-07-06",
  cohort: null,
};

describe("Founder HQ member activity", () => {
  it("separates a measured zero from unavailable activity and suppressed cohorts", () => {
    const { rerender } = render(
      <FounderMemberActivity activity={emptyActivity} />,
    );
    expect(screen.getAllByText("0")).toHaveLength(3);
    expect(
      screen.getByText("Cohort results require at least 10 signups."),
    ).toBeVisible();
    rerender(<FounderMemberActivity activity={null} />);
    expect(screen.queryByText("0")).not.toBeInTheDocument();
    expect(screen.getByRole("status")).toHaveTextContent(
      "Member activity could not be verified",
    );
  });

  it("shows rates with their correct denominators and hides sparse retention results", () => {
    const { rerender } = render(
      <FounderMemberActivity
        activity={{
          ...emptyActivity,
          cohort: { signups: 20, activated: 10, returned: 4 },
        }}
      />,
    );
    expect(screen.getByText("50% (10 of 20 signups)")).toBeVisible();
    expect(screen.getByText("40% (4 of 10 first-week visitors)")).toBeVisible();
    rerender(
      <FounderMemberActivity
        activity={{
          ...emptyActivity,
          cohort: { signups: 20, activated: 2, returned: null },
        }}
      />,
    );
    expect(
      screen.getByText("Requires at least 10 first-week visitors"),
    ).toBeVisible();
  });
});
