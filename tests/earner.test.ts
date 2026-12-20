import assert from "node:assert/strict";
import { test } from "node:test";
import { earnerOf } from "../src/multi/earner.ts";

const list = ["a", "b", "c"].map((slug) => ({ slug }));
const tiles = (a: string, b: string, c: string) => ({ a: { phase: a }, b: { phase: b }, c: { phase: c } });

test("the chosen stream earns whatever has the sound", () => {
  for (const main of ["a", "b", "c"]) assert.equal(earnerOf({ list, main, xp: "b", tiles: tiles("playing", "playing", "playing") }), "b");
});

test("a stall does not hand the XP to another stream", () => {
  assert.equal(earnerOf({ list, main: "a", xp: "b", tiles: tiles("playing", "waiting", "playing") }), "b");
  assert.equal(earnerOf({ list, main: "a", xp: "b", tiles: tiles("playing", "loading", "playing") }), null);
});

test("another stream stands in while the chosen one is off the air", () => {
  assert.equal(earnerOf({ list, main: "a", xp: "b", tiles: tiles("playing", "offline", "playing") }), "a");
  assert.equal(earnerOf({ list, main: "a", xp: "b", tiles: tiles("error", "offline", "playing") }), "c");
  assert.equal(earnerOf({ list, main: "a", xp: "b", tiles: tiles("error", "offline", "offline") }), null);
});

test("without a choice, or with one that was removed, the main stream earns", () => {
  assert.equal(earnerOf({ list, main: "c", xp: null, tiles: tiles("playing", "playing", "playing") }), "c");
  assert.equal(earnerOf({ list, main: "c", xp: "gone", tiles: tiles("playing", "playing", "playing") }), "c");
});

test("while the main stream starts, the XP does not jump to one that started sooner", () => {
  assert.equal(earnerOf({ list, main: "a", xp: null, tiles: tiles("loading", "playing", "playing") }), null);
});
