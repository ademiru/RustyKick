import assert from "node:assert/strict";
import { test } from "node:test";
import { addWatch, dayKey, lastDays, watchStats, type WatchLog } from "../src/state/watchMath.ts";

const at = (month: number, day: number, hour = 20, minute = 0) => new Date(2026, month, day, hour, minute).getTime();
const a = { slug: "a", name: "A" };
const b = { slug: "b", name: "B" };

test("time belongs to the local day it was played on, and channels add up over the week", () => {
  let log: WatchLog = {};
  log = addWatch(log, a, 60_000, at(11, 24, 23, 59));
  log = addWatch(log, a, 30_000, at(11, 25, 0, 1));
  log = addWatch(log, b, 120_000, at(11, 25, 0, 2));
  const s = watchStats(log, at(11, 25));
  assert.equal(s.today, 150_000);
  assert.deepEqual(s.days.slice(-2).map((d) => d.ms), [60_000, 150_000]);
  assert.equal(s.week, 210_000);
  assert.deepEqual(s.channels.map((c) => [c.slug, c.ms]), [["b", 120_000], ["a", 90_000]]);
});

test("the week before is kept for comparison and older days are dropped", () => {
  let log: WatchLog = {};
  for (const day of [1, 12, 18, 19]) log = addWatch(log, a, 1000, at(11, day));
  log = addWatch(log, a, 1000, at(11, 25));
  assert.deepEqual(Object.keys(log).sort(), ["2026-12-12", "2026-12-18", "2026-12-19", "2026-12-25"]);
  const s = watchStats(log, at(11, 25));
  assert.deepEqual([s.week, s.before], [2000, 2000]);
});

test("days follow the calendar across months and clock changes", () => {
  assert.deepEqual(lastDays(3, at(2, 1, 0, 30)), ["2026-02-27", "2026-02-28", "2026-03-01"]);
  for (const month of [2, 9]) for (let d = 1; d <= 31; d++) assert.equal(new Set(lastDays(14, at(month, d, 0, 5))).size, 14);
  assert.equal(dayKey(at(0, 5)), "2026-01-05");
});
