export const LIVE_ROOM_EARLY_MINUTES = 10;
export const LIVE_ROOM_GRACE_MINUTES = 15;

export function liveRoomClosesAt(startsAt: string, minutes: number) {
  return Date.parse(startsAt) + (minutes + LIVE_ROOM_GRACE_MINUTES) * 60_000;
}

export function liveRoomIsOpen(
  session: { starts_at: string; minutes: number; status: string },
  now: number,
) {
  const start = Date.parse(session.starts_at);
  return (session.status === "scheduled" || session.status === "live") &&
    Number.isFinite(start) && Number.isFinite(session.minutes) && session.minutes > 0 &&
    now >= start - LIVE_ROOM_EARLY_MINUTES * 60_000 &&
    now <= liveRoomClosesAt(session.starts_at, session.minutes);
}
