import assert from "node:assert/strict";
import { test } from "node:test";
import { setImmediate } from "node:timers/promises";
import { watchRecording } from "../src/player/recording.ts";

const channel = { id: 42, slug: "channel" };
const current = {
  id: "current", title: "Daily", startedAt: "2026-12-21T10:00:00.000Z",
  durationMs: 60_000, views: 0, category: null, thumbnail: null,
};
const previous = { ...current, id: "previous", startedAt: "2026-12-21T09:59:59.000Z" };
const restart = { ...current, id: "restart", startedAt: "2026-12-21T10:01:05.000Z" };
const source = { id: current.id, durationMs: 60_000, playbackUrl: "https://example.org/archive.m3u8" };

test("waits for the exact broadcast and its recording URL, even after a restart", async (t) => {
  t.mock.timers.enable({ apis: ["setTimeout"] });
  let lists = 0;
  const probes: string[] = [];
  const ready: string[] = [];
  const cancel = watchRecording(channel, "2026-12-21T13:00:00+03:00", {
    channelVideos: async () => ++lists === 1 ? [previous] : [restart, current, previous],
    vodSource: async (channelId, id) => {
      probes.push(`${channelId}:${id}`);
      if (probes.length === 1) throw new Error("No recording yet");
      return source;
    },
  }, (vod) => ready.push(vod.id));
  t.after(cancel);
  await setImmediate();
  for (let attempt = 0; attempt < 3; attempt++) {
    assert.deepEqual(ready, attempt === 2 ? [current.id] : []);
    t.mock.timers.tick(60_000);
    await setImmediate();
  }
  assert.deepEqual(probes, ["42:current", "42:current"]);
  assert.equal(lists, 3);
});

test("never guesses between conflicting video IDs and stops polling", async (t) => {
  t.mock.timers.enable({ apis: ["setTimeout"] });
  let lists = 0;
  let probes = 0;
  const cancel = watchRecording(channel, current.startedAt, {
    channelVideos: async () => {
      lists++;
      return [current, { ...current, id: "conflict" }];
    },
    vodSource: async () => { probes++; return source; },
  }, () => assert.fail("ambiguous recording"));
  t.after(cancel);
  for (let i = 0; i < 20; i++) {
    await setImmediate();
    t.mock.timers.tick(60_000);
  }
  assert.ok(lists > 1 && lists < 20);
  assert.equal(probes, 0);
});

test("a source change during the readiness probe discards the late result", async () => {
  const pending = Promise.withResolvers<typeof source>();
  let probes = 0;
  let shown = false;
  const cancel = watchRecording(channel, current.startedAt, {
    channelVideos: async () => [current],
    vodSource: () => { probes++; return pending.promise; },
  }, () => { shown = true; });
  await setImmediate();
  cancel();
  pending.resolve(source);
  await setImmediate();
  assert.equal(probes, 1);
  assert.equal(shown, false);
});
