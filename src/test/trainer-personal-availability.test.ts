// @vitest-environment node
import { expect, it } from "vitest";
import { asUser, createTestDatabase } from "./database";

it("protects PAID calendar rows and active private holds while allowing owners to manage personal time", async () => {
  const db = await createTestDatabase();
  const trainer = "da210000-0000-4000-8000-000000000001";
  const member = "da210000-0000-4000-8000-000000000002";
  const day = "2027-01-25";
  const insert = "INSERT INTO trainer_busy(trainer_id,day,time,source) VALUES ($1,$2,$3,'personal')";
  try {
    await db.query("INSERT INTO auth.users(id,email) VALUES ($1,'trainer@fixture.invalid'),($2,'member@fixture.invalid')", [trainer, member]);
    await db.query("UPDATE profiles SET role='trainer' WHERE id=$1", [trainer]);
    await db.query("INSERT INTO trainer_busy(trainer_id,day,time,source) VALUES ($1,$2,'07:00','booked')", [trainer, day]);
    await db.query("INSERT INTO private_booking_holds(trainer_id,member_id,day,time) VALUES ($1,$2,$3,'09:00')", [trainer, member, day]);
    await expect(asUser(db, member, insert, [member, day, "12:00"])).rejects.toThrow("Trainer calendar access required");
    await expect(asUser(db, member, insert, [trainer, day, "12:00"])).rejects.toThrow("Trainer calendar access required");
    await expect(asUser(db, member, insert, [trainer, day, "09:00"])).rejects.toThrow("Trainer calendar access required");
    await expect(asUser(db, trainer, insert, [trainer, day, "09:00"])).rejects.toThrow("pending private reservation");
    await expect(asUser(db, trainer, insert, [trainer, day, "ALL"])).rejects.toThrow("pending private reservation");
    await expect(asUser(db, trainer, insert, [trainer, day, "12:01"])).rejects.toThrow("Invalid availability time");
    await asUser(db, trainer, insert, [trainer, day, "12:00"]);
    await asUser(db, trainer, "DELETE FROM trainer_busy WHERE trainer_id=$1 AND day=$2", [trainer, day]);
    expect((await db.query("SELECT time,source FROM trainer_busy WHERE trainer_id=$1 AND day=$2", [trainer, day])).rows)
      .toEqual([{ time: "07:00", source: "booked" }]);
    await db.query("UPDATE private_booking_holds SET expires_at=now()-interval '1 minute' WHERE trainer_id=$1", [trainer]);
    await asUser(db, trainer, insert, [trainer, day, "ALL"]);
    expect((await db.query("SELECT time,source FROM trainer_busy WHERE trainer_id=$1 AND day=$2 ORDER BY time", [trainer, day])).rows)
      .toEqual([{ time: "07:00", source: "booked" }, { time: "ALL", source: "personal" }]);
  } finally {
    await db.close();
  }
}, 60000);
