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
