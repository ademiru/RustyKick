import assert from "node:assert/strict";
import { test } from "node:test";
import type { Activity, ChatMessage } from "../src/api/types.ts";
import { createEvents } from "../src/state/chatEvents.ts";
import { createChatLinks, requestKey } from "../src/state/chatLinks.ts";
import { DESK_HOURS, fresh, isDesk, type Desk } from "../src/state/desk.ts";

const say = (id: string, text: string, username = "Ada"): ChatMessage => ({
  id, at: "2026-12-22T10:02:03Z", user: { id: 1, username, slug: username.toLowerCase(), color: null },
  tokens: [{ text }], badges: [], replyTo: null,
});
const did = (kind: Activity["kind"], amount: number | null = null, user: string | null = "Ada"): Activity =>
  ({ kind, user, title: "Song request", text: "Tarkan – Kuzu Kuzu", amount, names: [] });
const texts = (feed: ReturnType<typeof createChatLinks>) => feed.links.get().entries.map((e) => e.url ?? e.request);
const take = (feed: ReturnType<typeof createChatLinks>, ...messages: ChatMessage[]) => {
  messages.forEach(feed.capture);
  feed.publish();
};
const snapshot = (feed: ReturnType<typeof createChatLinks>, strip: ReturnType<typeof createEvents>, savedAt = 1000): Desk => {
  const { entries: links, accepting } = feed.links.get();
  const { entries: events, totals, since } = strip.events.get();
  return JSON.parse(JSON.stringify({ savedAt, since, links, handled: feed.handled(), accepting, events, totals, followers: strip.followers() }));
};

test("a desk survives a restart: the queue returns, history adds only what was missed", () => {
  const feed = createChatLinks();
  const strip = createEvents();
  take(feed, say("1", "!sr first song"), say("2", "!sr second song"));
  feed.markOpened(feed.links.get().entries[0]);
  feed.dismissLink("2:request");
  feed.setAccepting(false);
  strip.countFollowers(100, 1);
  strip.add(did("gift", 5), 2);
  const saved = snapshot(feed, strip);
  assert.ok(isDesk(saved));

  const next = createChatLinks();
  const events = createEvents();
  next.restore(saved);
  events.restore(saved);
  assert.equal(next.links.get().accepting, false);
  next.setAccepting(true);
  take(next, say("1", "!sr first song"), say("2", "!sr second song"), say("3", "!sr third song"));
  assert.deepEqual(texts(next), ["first song", "third song"]);
  assert.equal(next.links.get().entries[0].opened, true);
  events.countFollowers(104, 3);
  assert.deepEqual(events.events.get().totals, { follows: 4, subs: 0, gifts: 5, kicks: 0, raids: 0 });
  events.add(did("sub"), 2);
  assert.equal(new Set(events.events.get().entries.map((e) => e.id)).size, 3);
});

test("a damaged or stale desk is refused whole", () => {
  const good = snapshot(createChatLinks(), createEvents());
  assert.ok(isDesk(good));
  const link = { id: "a", username: "Ada", at: "x", song: false };
  for (const bad of [null, {}, { ...good, totals: {} }, { ...good, links: [{ ...link, url: "javascript:alert(1)" }] },
    { ...good, links: [{ ...link, url: null }] }, { ...good, events: [{ id: "e", at: 1, a: { kind: "reward" } }] }]) assert.equal(isDesk(bad), false);
  assert.ok(fresh(good, 1000 + DESK_HOURS * 3_600_000 - 1));
  assert.ok(!fresh(good, 1000 + DESK_HOURS * 3_600_000));
  assert.ok(!fresh(good, 999));
});

test("closed requests and the limit per viewer keep songs out, but not links or songs paid for with points", () => {
  let limit = 1;
  const feed = createChatLinks(() => limit);
  take(feed, say("1", "!sr one"), say("2", "!sr two"), say("3", "!sr three", "Bob"));
  assert.deepEqual(texts(feed), ["one", "three"]);
  feed.markOpened(feed.links.get().entries[0]);
  take(feed, say("4", "!sr four"));
  assert.deepEqual(texts(feed), ["one", "three", "four"]);
  limit = 0;
  feed.setAccepting(false);
  take(feed, say("5", "!sr five"), say("6", "https://youtu.be/abc"));
  feed.captureActivity("7", did("reward"), 1);
  feed.publish();
  assert.deepEqual(feed.links.get().entries.slice(3).map((e) => [e.url ?? e.request, e.song]),
    [["https://youtu.be/abc", false], ["Tarkan – Kuzu Kuzu", true]]);
});

test("play next goes ahead of the waiting, never of the opened; clearing the chat keeps the songs", () => {
  const feed = createChatLinks();
  take(feed, say("1", "!sr one"), say("2", "!sr two"), say("3", "!sr three"), say("4", "https://example.org"));
  feed.markOpened(feed.links.get().entries[0]);
  feed.promote("3:request");
  assert.deepEqual(texts(feed).slice(0, 3), ["one", "three", "two"]);
  feed.promote("3:request");
  assert.deepEqual(texts(feed).slice(0, 3), ["one", "three", "two"]);
  feed.chatCleared();
  feed.publish();
  assert.deepEqual(texts(feed), ["one", "three", "two"]);
  feed.clearOpened();
  assert.deepEqual(texts(feed), ["three", "two"]);
});

test("the same song typed differently is one request; the counts outlive the list", () => {
  const feed = createChatLinks();
  take(feed, say("1", "!sr Tarkan - Kuzu Kuzu"), say("2", "!sr tarkan kuzu kuzu!", "Bob"));
  const [a, b] = feed.links.get().entries;
  assert.equal(requestKey(a), requestKey(b));
  const strip = createEvents();
  for (let i = 0; i < 250; i++) strip.add(did("kicks", 10), i);
  strip.add(did("reward"), 251);
  assert.equal(strip.events.get().entries.length, 200);
  assert.equal(strip.events.get().totals.kicks, 2500);
  strip.startOver();
  assert.deepEqual([strip.events.get().entries.length, strip.events.get().totals.kicks], [0, 0]);
});
