import assert from "node:assert/strict";
import { test } from "node:test";
import { replayEnd, replayPage, replayTimeline, type ReplayPages } from "../src/chat/replay.ts";

const start = Date.parse("2026-05-10T17:00:00.750Z");
const message = (id: string, ms: number) => ({
  id, at: new Date(start + ms).toISOString(), user: { id: 1, username: "Ada", slug: "ada", color: null },
  tokens: [{ text: id }], badges: [], replyTo: null,
});

test("replay excludes prefetched messages, includes ties and rewinds at a paused seek", () => {
  const pages: ReplayPages = new Map([
    [0, replayPage([message("old", 4900)], start)],
    [1, replayPage([message("a", 5200), message("b", 5200), message("b", 5200), message("later", 6000)], start)],
    [2, replayPage([message("future", 10000)], start)],
  ]);
  const rows = replayTimeline(pages, 1, 200);
  const visible = (ms: number) => rows.slice(0, replayEnd(rows, ms)).map((r) => r.id);
  assert.deepEqual(visible(5200), ["old", "a", "b"]);
  assert.deepEqual(visible(5199), ["old"]);
  assert.deepEqual(visible(9999), ["old", "a", "b", "later"]);
});

test("empty pages preserve context, skipped pages break it and busy pages do not displace history early", () => {
  const pages: ReplayPages = new Map([
    [0, replayPage([message("early", 100), message("past", 300)], start)],
    [2, replayPage([message("late", 12400), message("last", 14500)], start)],
  ]);
  assert.deepEqual(replayTimeline(pages, 2, 1).map((r) => r.id), ["late", "last"]);
  pages.set(1, []);
  const timeline = replayTimeline(pages, 2, 1);
  assert.deepEqual(timeline.slice(0, replayEnd(timeline, 10100)).map((r) => r.id), ["past"]);
});
