import { fireEvent, render, screen, within } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { FounderOperationalAlerts } from "./FounderOperationalAlerts";

const emptySupport = {
  pending: 0,
  failed: 0,
  urgentUnconfirmed: 0,
  stalePending: 0,
  sentLast7Days: 0,
  byTopic: [],
};

describe("Founder operational alerts", () => {
  it("prioritizes safety and payment signals and routes to existing review surfaces", () => {
    const onOpenSection = vi.fn();
    render(
      <FounderOperationalAlerts
        counts={{
          openReports: 2,
          pendingRefunds: 3,
          openAppeals: 1,
          supportDelivery: {
            ...emptySupport, pending: 3, failed: 5, urgentUnconfirmed: 4, stalePending: 1,
          },
        }}
        onOpenSection={onOpenSection}
      />,
    );
    const items = screen.getAllByRole("listitem");
    expect(items.map((item) => item.querySelector("p")?.textContent)).toEqual([
      "Safety reports to review (2)",
      "Urgent support requests with unconfirmed delivery (4)",
      "Refund operations waiting for review (3)",
      "Moderation appeals to review (1)",
      "Support emails with failed delivery (5)",
      "Support deliveries past their processing window (1)",
    ]);
    for (const index of [0, 1, 2]) {
      fireEvent.click(within(items[index]!).getByRole("button"));
    }
    expect(onOpenSection.mock.calls).toEqual([
      ["hq-safety"], ["hq-support-delivery"], ["hq-operations"],
    ]);
  });

  it("does not infer support health when support status could not be read", () => {
    render(
      <FounderOperationalAlerts
        counts={{ openReports: 0, pendingRefunds: 0, openAppeals: 1, supportDelivery: null }}
        onOpenSection={vi.fn()}
      />,
    );
    expect(screen.getByRole("status")).toHaveTextContent("Support delivery status is unavailable");
    expect(screen.getAllByRole("listitem")).toHaveLength(1);
    expect(screen.getByText("Moderation appeals to review", { exact: false })).toBeInTheDocument();
  });

  it("does not alert for contact messages pending within their normal lease", () => {
    render(
      <FounderOperationalAlerts
        counts={{
          openReports: 0, pendingRefunds: 0, openAppeals: 0,
          supportDelivery: { ...emptySupport, pending: 2, sentLast7Days: 5 },
        }}
        onOpenSection={vi.fn()}
      />,
    );
    expect(screen.getByText("No alerts in the queues checked.")).toBeInTheDocument();
    expect(screen.queryByRole("button")).not.toBeInTheDocument();
  });
});

it("keeps known urgent alerts visible when another count or a feature report is unavailable", () => {
  render(
    <FounderOperationalAlerts
      counts={{openReports:2,openAppeals:null,pendingRefunds:null,supportDelivery:emptySupport}}
      onOpenSection={vi.fn()}
    />,
  );
  expect(screen.getByRole("status")).toHaveTextContent("moderation appeals, refund operations");
  expect(screen.getByRole("button",{name:"Review safety reports to review"})).toBeInTheDocument();
  expect(screen.queryByText("No alerts in the queues checked.")).toBeNull();
});
