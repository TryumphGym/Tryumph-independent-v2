import { expect, it, vi } from "vitest";
import { describeError, reportRuntimeError } from "./runtime-reporting";

it("retains safe error metadata without copying provider payloads, stack or account context", () => {
  const cause = Object.assign(new TypeError("Synthetic private URL"), {
    status: 503,
  });
  const failure = new Error("Synthetic private profile", { cause });
  failure.stack = "Error: Synthetic private token";
  const log = vi.spyOn(console, "error").mockImplementation(() => {});
  try {
    reportRuntimeError(failure, {
      boundary: "profile_read",
      privateField: "Synthetic personal data",
    });
    expect(log).toHaveBeenCalledExactlyOnceWith(
      "Profile read failed",
      "Error caused by TypeError (status 503)",
    );
    expect(describeError({ message: "Synthetic credential" })).toBe(
      "Unclassified failure",
    );
    expect(
      describeError(new Error("Private", { cause: "Synthetic provider body" })),
    ).toBe("Error");
  } finally {
    log.mockRestore();
  }
});

it("limits cyclic cause chains and ignores unrecognized names and status values", () => {
  const failure = Object.assign(new Error("Private"), {
    name: "Synthetic private name",
    statusCode: 9999,
  });
  failure.cause = failure;
  expect(describeError(failure)).toBe("Error");
});
