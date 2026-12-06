export type QuietHours = {
  quiet_start: number | null;
  quiet_end: number | null;
  quiet_timezone: string | null;
};

/** Applies the account's time zone, including overnight windows and DST. */
export function isNotificationQuiet(
  preferences: QuietHours | null | undefined,
  now = new Date(),
) {
  if (
    preferences?.quiet_start == null ||
    preferences.quiet_end == null ||
    !preferences.quiet_timezone
  )
    return false;
  const {
    quiet_start: start,
    quiet_end: end,
    quiet_timezone: timeZone,
  } = preferences;
  try {
    const parts = new Intl.DateTimeFormat("en-US", {
      timeZone,
      hour: "numeric",
      minute: "numeric",
      hourCycle: "h23",
    }).formatToParts(now);
    const minute =
      Number(parts.find((part) => part.type === "hour")?.value) * 60 +
      Number(parts.find((part) => part.type === "minute")?.value);
    return start < end
      ? minute >= start && minute < end
      : minute >= start || minute < end;
  } catch {
    return true;
  }
}
