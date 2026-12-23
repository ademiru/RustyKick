import assert from "node:assert/strict";
import { test, type TestContext } from "node:test";
import type { ChatIdentity } from "../src/api/types.ts";
import { createLooks } from "../src/state/identityLooks.ts";

const badge = (key: string, channel: boolean, selected = false) =>
  ({ key, channel, selected, badge: { type: key, text: key, count: null, src: null, tier: null, sortOrder: null } });
const start = (): ChatIdentity => ({ color: "#111111", badges: [badge("a", true, true), ...["g1", "g2", "g3", "g4", "g5"].map((k) => badge(k, false))] });

/** A Kick that keeps what it is told, until `fail` says otherwise. */
function setup(t: TestContext, from = start()) {
  t.mock.timers.enable({ apis: ["setTimeout"] });
  let kick = from;
  const writes: [number, string | null, string[]][] = [];
  const refused: unknown[] = [];
  const state = { fail: false, hold: null as Promise<void> | null };
  const looks = createLooks({
    read: async () => kick,
    write: async (channel, _user, color, keys) => {
      writes.push([channel, color, keys]);
      await state.hold;
      if (state.fail) throw new Error("no");
      kick = { color: color ?? kick.color, badges: kick.badges.map((b) => ({ ...b, selected: keys.includes(b.key) })) };
      return kick;
    },
    refused: (e) => refused.push(e),
  });
  const settle = async () => {
    t.mock.timers.tick(1000);
    for (let i = 0; i < 12; i++) await Promise.resolve();
  };
  const look = (channel = 1) => looks.store.get().map[`9:${channel}`];
  const worn = () => look().now!.badges.filter((b) => b.selected).map((b) => b.key);
  return { looks, writes, refused, state, settle, look, worn };
}

test("several quick choices are one save, and the color is only sent when it changed", async (t) => {
  const { looks, writes, settle, look, worn } = setup(t);
  await looks.open(1, 9);
  looks.toggleBadge(1, 9, "g1");
  looks.toggleBadge(1, 9, "g2");
  looks.toggleBadge(1, 9, "a");
  assert.deepEqual(worn(), ["g1", "g2"]);
  await settle();
  assert.deepEqual(writes, [[1, null, ["g1", "g2"]]]);
  looks.setColor(1, 9, "#222222");
  await settle();
  assert.deepEqual(writes[1], [1, "#222222", ["g1", "g2"]]);
  assert.equal(look().now, look().saved);
});

test("a full section takes no fifth badge, and undoing a choice sends nothing", async (t) => {
  const { looks, writes, settle, worn } = setup(t);
  await looks.open(1, 9);
  for (const k of ["g1", "g2", "g3", "g4", "g5"]) looks.toggleBadge(1, 9, k);
  assert.deepEqual(worn(), ["a", "g1", "g2", "g3", "g4"]);
  for (const k of ["g1", "g2", "g3", "g4"]) looks.toggleBadge(1, 9, k);
  await settle();
  assert.deepEqual(writes, []);
});

test("a refused save returns to what Kick has and says so once", async (t) => {
  const { looks, refused, state, settle, look, worn } = setup(t);
  await looks.open(1, 9);
  state.fail = true;
  looks.setColor(1, 9, "#222222");
  looks.toggleBadge(1, 9, "g1");
  await settle();
  assert.equal(refused.length, 1);
  assert.equal(look().now!.color, "#111111");
  assert.deepEqual(worn(), ["a"]);
  await settle();
  assert.equal(refused.length, 1);
});

test("a choice made during a save is kept and saved next, never at the same time", async (t) => {
  const { looks, writes, state, settle, worn } = setup(t);
  await looks.open(1, 9);
  const gate = Promise.withResolvers<void>();
  state.hold = gate.promise;
  looks.toggleBadge(1, 9, "g1");
  await settle();
  looks.toggleBadge(1, 9, "g2");
  await settle();
  assert.equal(writes.length, 1);
  gate.resolve();
  await settle();
  await settle();
  assert.deepEqual(writes.map((w) => w[2]), [["a", "g1"], ["a", "g1", "g2"]]);
  assert.deepEqual(worn(), ["a", "g1", "g2"]);
});

test("each channel keeps its own color", async (t) => {
  const { looks, writes, settle, look } = setup(t);
  await looks.open(1, 9);
  await looks.open(2, 9);
  looks.setColor(1, 9, "#222222");
  await settle();
  assert.equal(look(1).now!.color, "#222222");
  assert.equal(look(2).now!.color, "#111111");
  assert.deepEqual(writes.map((w) => w[0]), [1]);
});

test("opening the panel again soon doesn't ask Kick again", async (t) => {
  t.mock.timers.enable({ apis: ["Date"] });
  let reads = 0;
  const looks = createLooks({ read: async () => (reads++, start()), write: async () => start(), refused: () => {} });
  await looks.open(1, 9);
  await looks.open(1, 9);
  assert.equal(reads, 1);
  t.mock.timers.tick(61_000);
  await looks.open(1, 9);
  assert.equal(reads, 2);
});
