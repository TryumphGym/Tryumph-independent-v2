export function asLocalCalendarInput(value: string) {
  const date = new Date(value);
  return new Date(date.getTime() - date.getTimezoneOffset() * 60_000)
    .toISOString()
    .slice(0, 16);
}

export function readLocalCalendarDate(value: string) {
  const date = new Date(value);
  return Number.isFinite(date.getTime()) &&
    asLocalCalendarInput(date.toISOString()) === value
    ? date
    : null;
}

export const MAX_WEEKLY_OCCURRENCES = 12;

export function weeklyCalendarDates(firstLocal: string, occurrences: number) {
  const first = readLocalCalendarDate(firstLocal);
  if (
    !first ||
    !Number.isInteger(occurrences) ||
    occurrences < 1 ||
    occurrences > MAX_WEEKLY_OCCURRENCES
  ) {
    return null;
  }

  // Advance the calendar date without converting seven local days to a fixed
  // elapsed duration. Each occurrence is then resolved in the device zone.
  const localClock = new Date(firstLocal + "Z");
  const dates: [Date, ...Date[]] = [first];
  for (let index = 1; index < occurrences; index++) {
    localClock.setUTCDate(localClock.getUTCDate() + 7);
    const next = readLocalCalendarDate(localClock.toISOString().slice(0, 16));
    if (!next) return null;
    dates.push(next);
  }
  return dates;
}
