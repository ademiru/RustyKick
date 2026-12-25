import assert from "node:assert/strict";
import { mock, test } from "node:test";
import type { ChatMessage } from "../src/api/types.ts";
import { createOutbox, ECHO_MS, tokensOf } from "../src/state/outbox.ts";

const message = (id: string, content: string, clientRef?: string): ChatMessage => ({
  id, at: "2026-12-25T10:00:00Z", user: { id: 1, username: "me", slug: "me", color: null }, badges: [], replyTo: null, tokens: tokensOf(content), clientRef,
});

function setup(history: () => Promise<ChatMessage[] | null> = async () => []) {
  const seen: string[] = [];
  const asked = { times: 0 };
  const box = createOutbox({
    show: (m, fate) => seen.push(`${m.id}:${fate.by}`),
    drop: (id) => seen.push(`drop ${id}`),
    history: async () => {
      asked.times++;
      const list = await history();
      list?.forEach((m) => box.arrived(m));
      return list;
    },
  });
  return { box, seen, asked };
}

const later = async () => {
  mock.timers.tick(ECHO_MS);
  for (let i = 0; i < 10; i++) await Promise.resolve();
};

test("a message Kick withholds is shown at once, even before the send is answered", async (t) => {
  t.mock.timers.enable({ apis: ["setTimeout"] });
  const { box, seen } = setup();
  box.open(message("r1", "selam"));
  box.withheld("r1");
  box.accepted("r1");
  box.withheld("r1");
  assert.deepEqual(seen, ["r1:withheld"]);
});

test("a message that arrives says nothing and asks nothing", async () => {
  mock.timers.enable({ apis: ["setTimeout"] });
  const { box, seen, asked } = setup();
  box.open(message("r1", "selam"));
  box.accepted("r1");
  box.arrived(message("m1", "selam", "r1"));
  await later();
  assert.deepEqual([seen, asked.times], [[], 0]);
  mock.timers.reset();
});

test("silence is checked against the history before anything is claimed", async () => {
  mock.timers.enable({ apis: ["setTimeout"] });
  const found = setup(async () => [message("m1", "selam", "r1")]);
  const gone = setup(async () => [message("m2", "başka", "r9")]);
  const dark = setup(async () => null);
  for (const { box } of [found, gone, dark]) {
    box.open(message("r1", "selam"));
    box.accepted("r1");
  }
  await later();
  assert.deepEqual(found.seen, []);
  assert.deepEqual(gone.seen, ["r1:missing"]);
  assert.deepEqual(dark.seen, ["r1:unconfirmed"]);
  gone.box.arrived(message("m1", "selam", "r1"));
  assert.deepEqual(gone.seen, ["r1:missing", "drop r1"]);
  mock.timers.reset();
});

test("the same words sent twice are two messages; without a reference the oldest is meant", async () => {
  mock.timers.enable({ apis: ["setTimeout"] });
  const { box, seen } = setup();
  for (const ref of ["r1", "r2"]) {
    box.open(message(ref, "gg [emote:5:KEKW]"));
    box.accepted(ref);
  }
  box.arrived(message("m1", "gg  [emote:5:KEKW]"));
  await later();
  assert.deepEqual(seen, ["r2:missing"]);
  mock.timers.reset();
});

test("a refused message and a left chat leave nothing behind", async () => {
  mock.timers.enable({ apis: ["setTimeout"] });
  const { box, seen } = setup();
  box.open(message("r1", "a"));
  box.cancel("r1");
  box.accepted("r1");
  box.open(message("r2", "b"));
  box.accepted("r2");
  box.reset();
  box.withheld("r2");
  await later();
  assert.deepEqual(seen, []);
  mock.timers.reset();
});
