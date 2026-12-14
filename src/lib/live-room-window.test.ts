import { expect, it } from "vitest";
import { liveRoomClosesAt, liveRoomIsOpen } from "./live-room-window";

it("uses one room window for listing and token authority, excluding cancelled or ended classes", () => {
  const row = {starts_at:"2026-12-14T15:00:00Z",minutes:30,status:"scheduled"};
  const start = Date.parse(row.starts_at);
  const open = (minutes: number) => liveRoomIsOpen(row,start+minutes*60_000);
  expect(open(-11)).toBe(false);
  expect(open(-10)).toBe(true);
  expect(open(45)).toBe(true);
  expect(open(46)).toBe(false);
  expect(liveRoomClosesAt(row.starts_at,row.minutes)).toBe(start+45*60_000);
  expect(liveRoomIsOpen({...row,status:"cancelled"},start)).toBe(false);
  expect(liveRoomIsOpen({...row,status:"ended"},start)).toBe(false);
});
