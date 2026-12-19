import assert from "node:assert/strict";
import { test } from "node:test";
import { gains, xpStats, type XpSample } from "../src/state/xpMath.ts";

const H = 3_600_000;

test("a level-up counts the rest of the old level plus the new progress", () => {
  const s: XpSample[] = [[0, 35, 4500, 10], [1, 36, 6, 4800]];
  assert.deepEqual(gains(s), [[1, 16]]);
});

test("unchanged or backwards readings add nothing", () => {
  const s: XpSample[] = [[0, 35, 100, 10], [1, 35, 100, 10], [2, 35, 90, 20], [3, 38, 1, 99]];
  assert.deepEqual(gains(s), []);
});

test("stats split today, the last hour and hourly bins", () => {
  const now = new Date(2026, 11, 19, 20, 30).getTime();
  const s: XpSample[] = [
    [now - 26 * H, 35, 0, 500], // yesterday, outside the bins
    [now - 25 * H, 35, 40, 460],
    [now - 2 * H, 35, 40, 460],
    [now - 90 * 60_000, 35, 48, 452],
    [now - 10 * 60_000, 35, 60, 240],
  ];
  const st = xpStats(s, now);
  assert.equal(st.today, 20);
  assert.equal(st.lastHour, 12);
  assert.equal(st.hours[22], 8);
  assert.equal(st.hours[23], 12);
  assert.equal(st.etaHours, 2);
});
