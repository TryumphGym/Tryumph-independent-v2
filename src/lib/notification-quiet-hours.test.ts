import { expect, it } from "vitest";
import { isNotificationQuiet } from "./notification-quiet-hours";

it("honors inclusive start, exclusive end and both sides of an overnight window", () => {
  const rules = {
    quiet_start: 1320,
    quiet_end: 420,
    quiet_timezone: "America/Chicago",
  };
  expect(isNotificationQuiet(rules, new Date("2026-12-06T04:00:00Z"))).toBe(
    true,
  );
  expect(isNotificationQuiet(rules, new Date("2026-12-06T12:59:00Z"))).toBe(
    true,
  );
  expect(isNotificationQuiet(rules, new Date("2026-12-06T13:00:00Z"))).toBe(
    false,
  );
  expect(isNotificationQuiet(rules, new Date("2026-06-06T03:00:00Z"))).toBe(
    true,
  );
  expect(isNotificationQuiet(null, new Date())).toBe(false);
});

it("suppresses optional alerts if a stored timezone cannot be interpreted", () => {
  expect(
    isNotificationQuiet({
      quiet_start: 0,
      quiet_end: 1,
      quiet_timezone: "Invalid",
    }),
  ).toBe(true);
});
