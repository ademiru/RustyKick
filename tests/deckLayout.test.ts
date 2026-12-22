import assert from "node:assert/strict";
import { test } from "node:test";
import { add, isDeck, PANELS, place, PRESETS, rects, remove, resize, step, type Deck } from "../src/state/deckLayout.ts";

const ids = (deck: Deck | null) => deck?.map((c) => c.panels.map((p) => p.id).join("+")).join(" | ");
const full = (deck: Deck) => {
  assert.ok(isDeck(deck));
  assert.ok(Math.abs(deck.reduce((n, c) => n + c.w, 0) - 100) < 1e-6);
  for (const c of deck) assert.ok(Math.abs(c.panels.reduce((n, p) => n + p.h, 0) - 100) < 1e-6);
};

test("presets are valid, and damaged or chatless layouts are refused", () => {
  Object.values(PRESETS).forEach(full);
  for (const bad of [null, [], {}, [{ w: 1, panels: [] }], [{ w: 100, panels: [{ id: "songs", h: 100 }] }],
    [{ w: 0, panels: [{ id: "chat", h: 100 }] }], [{ w: 9, panels: [{ id: "chat", h: 1 }, { id: "chat", h: 1 }] }],
    [{ w: 9, panels: [{ id: "chat", h: 1 }, { id: "gone", h: 1 }] }], [null]]) assert.equal(isDeck(bad), false);
});

test("a panel lands on the chosen side and its old column closes", () => {
  const deck = PRESETS.streamer;
  assert.equal(ids(place(deck, "links", "chat", "right")), "songs | chat | links");
  assert.equal(ids(place(deck, "links", "chat", "top")), "songs | links+chat");
  assert.equal(ids(place(deck, "links", "songs", "top")), "links+songs | chat");
  assert.equal(ids(place(place(deck, "links", "chat", "bottom"), "songs", "chat", "left")), "songs | chat+links");
  assert.deepEqual(place(deck, "chat", "songs", "left").map((c) => Math.round(c.w)), [72, 28]);
  assert.equal(place(deck, "chat", "chat", "left"), deck);
  full(place(deck, "chat", "songs", "bottom"));
});

test("every panel can be added and removed, but never the chat", () => {
  let deck: Deck = PRESETS.chat;
  for (const id of PANELS) full((deck = add(deck, id)));
  assert.equal(deck.flatMap((c) => c.panels).length, PANELS.length);
  for (const id of PANELS) full((deck = remove(deck, id)));
  assert.equal(ids(deck), "chat");
});

test("steps swap, change column, open one at the edge, and stop at the end", () => {
  const deck = PRESETS.streamer;
  assert.equal(ids(step(deck, "links", "top")), "links+songs | chat");
  assert.equal(step(deck, "links", "bottom"), null);
  assert.equal(ids(step(deck, "songs", "left")), "songs | links | chat");
  assert.equal(ids(step(deck, "songs", "right")), "links | chat+songs");
  assert.equal(step(deck, "chat", "right"), null);
  assert.equal(ids(step(remove(deck, "links"), "chat", "left")), "chat | songs");
});

test("edges move only their neighbours and respect the minimum", () => {
  const deck = PRESETS.moderator;
  assert.deepEqual(resize(deck, 0, null, 5, 15).map((c) => c.w), [37, 33, 30]);
  assert.deepEqual(resize(deck, 0, null, -90, 15).map((c) => c.w), [15, 55, 30]);
  assert.deepEqual(resize(deck, 2, 0, 90, 20)[2].panels.map((p) => p.h), [80, 20]);
  const { panels, edges } = rects(deck);
  assert.deepEqual(panels.get("log"), { x: 70, y: 55, w: 30, h: 45 });
  assert.equal(edges.length, 4);
});
