import assert from "node:assert/strict";
import { test } from "node:test";
import type { Activity } from "../src/api/types.ts";
import { createEvents } from "../src/state/chatEvents.ts";

const event = (kind: Activity["kind"], user: string | null = "Ada"): Activity => ({ kind, user, title: null, text: null, amount: null, names: [] });
const shown = (feed: ReturnType<typeof createEvents>) => feed.events.get().entries.map((e) => [e.a.kind, e.a.user, e.a.amount]);

test("events are newest first, capped, and leave rewards to the chat", () => {
  const feed = createEvents();
  feed.add(event("sub"), 1);
  feed.add(event("reward"), 2);
  feed.add(event("raid", "Bob"), 3);
  assert.deepEqual(shown(feed), [["raid", "Bob", null], ["sub", "Ada", null]]);
  for (let i = 0; i < 250; i++) feed.add(event("follow", `u${i}`), i);
  const { entries } = feed.events.get();
  assert.equal(entries.length, 200);
  assert.equal(entries[0].a.user, "u249");
  assert.equal(new Set(entries.map((e) => e.id)).size, 200);
});

test("only rises in the follower count show, and consecutive ones add up in one entry", () => {
  const feed = createEvents();
  const heard: (number | null)[] = [];
  const off = feed.onEvent((e) => heard.push(e.a.amount));
  feed.countFollowers(100, 1);
  feed.countFollowers(100, 2);
  assert.deepEqual(shown(feed), []);
  feed.countFollowers(103, 3);
  feed.countFollowers(101, 4);
  feed.countFollowers(102, 5);
  assert.deepEqual(shown(feed), [["follow", null, 4]]);
  assert.equal(feed.events.get().entries[0].at, 5);
  assert.deepEqual(heard, [3, 1]);
  off();
  feed.add(event("sub"), 6);
  feed.countFollowers(104, 7);
  assert.deepEqual(shown(feed), [["follow", null, 2], ["sub", "Ada", null], ["follow", null, 4]]);
});

test("a named follow is never merged into the count, and another channel starts over", () => {
  const feed = createEvents();
  feed.countFollowers(10, 1);
  feed.add(event("follow"), 2);
  feed.countFollowers(11, 3);
  assert.deepEqual(shown(feed), [["follow", null, 1], ["follow", "Ada", null]]);
  feed.reset();
  feed.countFollowers(5000, 4);
  assert.deepEqual(shown(feed), []);
});
