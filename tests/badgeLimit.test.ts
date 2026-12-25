import assert from "node:assert/strict";
import test from "node:test";
import { splitBadges } from "../src/chat/badgeLimit.ts";

const of = (...types: string[]) => types.map((type) => ({ type }));
const types = (list: readonly { type: string }[]) => list.map((b) => b.type);

test("a moderator badge is never the one hidden, and Kick's order is kept", () => {
  const { shown, more } = splitBadges(of("level", "kick_whale", "sub_gifter", "subscriber", "moderator"), 2);
  assert.deepEqual(types(shown), ["subscriber", "moderator"]);
  assert.deepEqual(types(more), ["level", "kick_whale", "sub_gifter"]);
});

test("one badge over the limit is shown instead of a +1", () => {
  assert.equal(splitBadges(of("level", "vip", "subscriber", "og"), 3).more.length, 0);
  assert.equal(splitBadges(of("level", "vip", "subscriber", "og", "bot"), 3).more.length, 2);
});

test("zero shows everything", () => {
  assert.equal(splitBadges(of("a", "b", "c", "d", "e", "f"), 0).shown.length, 6);
});
