import assert from "node:assert/strict";
import test from "node:test";
import { momentDetector, type Moment, type Said } from "../src/lib/moments.ts";

const T = 1_700_000_000_000;
/** One message a second from many people for `seconds`. */
const calm = (seconds: number, from = 0): Said[] => Array.from({ length: seconds }, (_, i) => ({ at: T + (from + i) * 1000, user: i % 30, word: `w${i}` }));
const crowd = (n: number, second: number, word = "LOL", users = n): Said[] => Array.from({ length: n }, (_, i) => ({ at: T + (second + Math.floor(i / 10)) * 1000, user: 100 + (i % users), word }));
function run(said: Said[]) {
  const hear = momentDetector();
  const seen = new Map<number, Moment>();
  for (const s of said) {
    const m = hear(s);
    if (m) seen.set(m.at, m);
  }
  return [...seen.values()];
}

test("a crowd after a calm stretch is one moment, with what they said", () => {
  const found = run([...calm(120), ...crowd(40, 120)]);
  assert.equal(found.length, 1);
  assert.equal(found[0].word, "LOL");
  assert.ok(found[0].factor > 4, String(found[0].factor));
  assert.ok(Math.abs(found[0].at - (T + 120_000)) <= 6_000);
});

test("a chat that is always fast is not a moment", () => {
  const fast = Array.from({ length: 1500 }, (_, i) => ({ at: T + Math.floor(i / 6) * 1000, user: i % 200, word: null }));
  assert.deepEqual(run(fast), []);
});

test("one person flooding is not a crowd", () => {
  assert.deepEqual(run([...calm(120), ...crowd(40, 120, "SPAM", 2)]), []);
});

test("nothing is judged before it is known what is usual", () => {
  assert.deepEqual(run([...calm(20), ...crowd(40, 20)]), []);
});

test("two crowds a while apart are two moments", () => {
  assert.equal(run([...calm(120), ...crowd(40, 120), ...calm(150, 130), ...crowd(60, 280, "GG")]).length, 2);
});
