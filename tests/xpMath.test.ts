import assert from "node:assert/strict";
import { test } from "node:test";
import type { Challenge } from "../src/api/types.ts";
import { gains, playbackMs, watchEvidence, xpEvidence, xpStats, type XpSample } from "../src/state/xpMath.ts";

const H = 3_600_000;

test("count only moving playback, not seeks, stalls or suspended time", () => {
  const media = { paused: false, seeking: false, ended: false, readyState: 4, playbackRate: 1 };
  for (const patch of [{ paused: true }, { seeking: true }, { ended: true }, { readyState: 1 }]) {
    assert.equal(playbackMs(1000, 1, { ...media, ...patch }), 0);
  }
  for (const movement of [0, -1, 20]) assert.equal(playbackMs(1000, movement, media), 0);
  // A minimized window samples once a minute: all of it was played, but no more than the time that passed.
  assert.equal(playbackMs(60000, 60, media), 60000);
  assert.equal(playbackMs(60000, 20, media), 20000);
  assert.equal(playbackMs(60000, 0, media), 0);
  assert.equal(playbackMs(60000, 90, media), 0);
  assert.equal(playbackMs(1000, 0.5, media), 500);
  assert.equal(playbackMs(1000, 2, { ...media, playbackRate: 2 }), 1000);
});

const challenge = (recurrence: string, progress: number, endsAt = null as string | null): Challenge => ({
  id: recurrence, recurrence, progress, endsAt, threshold: 60, name: "", description: "", status: progress < 60 ? "in_progress" : "claimed",
  featured: false, claimedAt: null, animation: null, won: null,
});

test("watch confirmation requires comparable account readings, never stacks overlapping or delayed updates", () => {
  const read = watchEvidence();
  assert.equal(read([challenge("event", 5), challenge("daily", 60)]), null);
  assert.equal(read([challenge("daily", 58), challenge("weekly", 15)]), 0);
  assert.equal(read([challenge("daily", 60), challenge("weekly", 15)]), 2);
  assert.equal(read([challenge("weekly", 17)]), 2);
  assert.equal(read([challenge("weekly", 19)]), 4);
});

test("a new window or playback segment needs a fresh baseline", () => {
  const read = watchEvidence();
  read([challenge("daily", 4, "day1")]);
  assert.equal(read([challenge("daily", 15, "day2")]), 0);
  assert.equal(read([challenge("daily", 16, "day2")]), 1);
  assert.equal(watchEvidence()([challenge("daily", 18, "day2")]), 0);
});

test("resume skips paused gains and delayed duplicates without losing earlier progress", () => {
  const read = watchEvidence();
  read([challenge("daily", 4), challenge("weekly", 10)], 1);
  assert.equal(read([challenge("daily", 6), challenge("weekly", 10)], 1), 2);
  assert.equal(read([challenge("daily", 8), challenge("weekly", 10)], 2), 2);
  assert.equal(read([challenge("daily", 8), challenge("weekly", 12)], 2), 2);
  assert.equal(read([challenge("daily", 10)], 2), 4);
  const xp = xpEvidence();
  xp([1, 1, 10, 90], true);
  assert.equal(xp([2, 1, 14, 86])?.amount, 4);
  assert.equal(xp([3, 1, 23, 77], true), null);
  assert.equal(xp([4, 1, 25, 75])?.amount, 2);
});

test("a stale reading cannot make the same XP appear twice", () => {
  assert.deepEqual(gains([[0, 1, 10, 90], [1, 1, 14, 86], [2, 1, 10, 90], [3, 1, 14, 86]]), [[1, 4]]);
});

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
