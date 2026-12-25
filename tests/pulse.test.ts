import assert from "node:assert/strict";
import test from "node:test";
import { pulse } from "../src/lib/pulse.ts";

const top = (wave: number[]) => wave.indexOf(Math.max(...wave));

test("the wave peaks where the messages were", () => {
  const burst = Array.from({ length: 20 }, () => 7_500);
  const wave = pulse([1_000, 3_000, ...burst], 0, 10_000, 100);
  assert.equal(wave.length, 100);
  assert.equal(top(wave), 75);
  assert.equal(Math.max(...wave), 1);
});

test("a quiet chat stays low instead of filling the height", () => {
  assert.ok(Math.max(...pulse([5_000], 0, 10_000, 50)) < 0.5);
});

test("messages outside the window and an empty window add nothing", () => {
  assert.deepEqual(pulse([-60_000, 60_000], 0, 10_000, 4), [0, 0, 0, 0]);
  assert.deepEqual(pulse([5], 10, 10, 8), []);
});
