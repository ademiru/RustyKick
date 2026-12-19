import assert from "node:assert/strict";
import { test } from "node:test";
import { exhausted, histogram, inRange, matchesRest, needsAll, NO_FILTERS, positionOf, sortStreams, type Context, type Stream } from "../src/browse/filters.ts";

const now = Date.parse("2026-12-18T12:00:00Z");
const s = (slug: string, viewers: number, hoursAgo: number, more: Partial<Stream> = {}): Stream => ({
  slug,
  name: slug,
  title: "",
  viewers,
  viewersHidden: false,
  mature: false,
  startedAt: new Date(now - hoursAgo * 3_600_000).toISOString(),
  ...more,
});
const ctx: Context = { now, query: "", followed: new Set(["a"]), average: (x) => (x === "a" ? 40 : null) };

test("viewer range is inclusive, and hidden counts leave it", () => {
  const f = { ...NO_FILTERS, min: 50, max: 200 };
  assert.ok(inRange(s("b", 50, 1), f, ctx) && inRange(s("b", 200, 1), f, ctx));
  assert.ok(!inRange(s("b", 49, 1), f, ctx) && !inRange(s("b", 201, 1), f, ctx));
  assert.ok(!inRange(s("b", 100, 1, { viewersHidden: true }), f, ctx));
  assert.ok(inRange(s("b", 100, 1, { viewersHidden: true }), NO_FILTERS, ctx));
});

test("average replaces the current count where one is known", () => {
  const f = { ...NO_FILTERS, max: 50, average: true };
  assert.ok(inRange(s("a", 900, 1), f, ctx));
  assert.ok(!inRange(s("b", 900, 1), f, ctx));
});

test("age, words, follow and mature", () => {
  assert.ok(matchesRest(s("b", 1, 0.5), { ...NO_FILTERS, age: "fresh" }, ctx));
  assert.ok(!matchesRest(s("b", 1, 4), { ...NO_FILTERS, age: "mid" }, ctx));
  assert.ok(matchesRest(s("b", 1, 4), { ...NO_FILTERS, age: "long" }, ctx));
  assert.ok(matchesRest(s("b", 1, 1, { title: "İSTANBUL turu" }), { ...NO_FILTERS, words: ["istanbul"] }, ctx));
  assert.ok(!matchesRest(s("b", 1, 1, { title: "Slot gecesi" }), { ...NO_FILTERS, without: ["slot"] }, ctx));
  assert.ok(!matchesRest(s("a", 1, 1), { ...NO_FILTERS, follow: "new" }, ctx));
  assert.ok(!matchesRest(s("b", 1, 1, { mature: true }), { ...NO_FILTERS, mature: "hide" }, ctx));
});

test("sorting and when reading may stop", () => {
  const list = [s("a", 10, 1), s("b", 30, 3), s("c", 20, 2)];
  assert.deepEqual(sortStreams(list, { ...NO_FILTERS, sort: "fewest" }, ctx).map((x) => x.slug), ["a", "c", "b"]);
  assert.deepEqual(sortStreams(list, { ...NO_FILTERS, sort: "longest" }, ctx).map((x) => x.slug), ["b", "c", "a"]);
  assert.ok(exhausted(s("z", 9, 1), { ...NO_FILTERS, min: 10 }));
  assert.ok(!exhausted(s("z", 9, 1), { ...NO_FILTERS, min: 10, sort: "newest" }));
  assert.ok(needsAll({ ...NO_FILTERS, sort: "newest" }) && !needsAll(NO_FILTERS));
});

test("English and Turkish stream titles remain searchable across languages", () => {
  const channel = s("name", 120, 1, { title: "LIVE · İSTANBUL · IĞDIR" });
  for (const query of ["live", "istanbul", "ığdır"]) {
    assert.ok(matchesRest(channel, NO_FILTERS, { ...ctx, query }));
  }
  assert.ok(!matchesRest(channel, { ...NO_FILTERS, without: ["live"] }, ctx));
});

test("hidden counts cannot prove that the next page is below the minimum", () => {
  assert.equal(exhausted(s("hidden", 0, 1, { viewersHidden: true }), { ...NO_FILTERS, min: 100 }), false);
});

test("viewer scale", () => {
  const h = histogram([0, 4, 5, 60_000]);
  assert.equal(h[0], 2);
  assert.equal(h[1], 1);
  assert.equal(h.at(-1), 1);
  assert.equal(positionOf(0), 0);
  assert.equal(positionOf(75), 4.5);
  assert.equal(positionOf(1e9), 12);
});
