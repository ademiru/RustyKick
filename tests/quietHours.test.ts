import assert from "node:assert/strict";
import { test } from "node:test";
import { inQuietHours, isClockTime } from "../src/state/quietHours.ts";

const local = (hour: number, minute: number) => new Date(2026, 0, 12, hour, minute, 59);

test("overnight quiet hours include midnight and stop at the exact end minute", () => {
  const muted = (hour: number, minute: number) => inQuietHours("22:30", "07:15", local(hour, minute));
  assert.equal(muted(22, 29), false);
  assert.equal(muted(22, 30), true);
  assert.equal(muted(0, 0), true);
  assert.equal(muted(7, 14), true);
  assert.equal(muted(7, 15), false);
});

test("same-day windows do not spill overnight; equal endpoints mute all day", () => {
  assert.equal(inQuietHours("09:00", "10:00", local(9, 30)), true);
  assert.equal(inQuietHours("09:00", "10:00", local(23, 30)), false);
  assert.equal(inQuietHours("09:00", "09:00", local(9, 0)), true);
  assert.equal(inQuietHours("09:00", "09:00", local(0, 0)), true);
});

test("only valid zero-padded times can be restored from storage", () => {
  for (const time of [null, 1234, "", "8:00", "24:00", "12:60", "12:00:00"]) assert.equal(isClockTime(time), false);
  for (const time of ["00:00", "09:15", "23:59"]) assert.equal(isClockTime(time), true);
});
