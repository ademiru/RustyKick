import { test } from "node:test";
import assert from "node:assert/strict";
import { restoreSession } from "../src/state/sessionRestore.ts";
import { readHandoff } from "../src/state/updateTabs.ts";

const viewer = { id: 17, username: "viewer", slug: "viewer", avatar: null };

test("a rate limit delays restoration without announcing logout", async (t) => {
  t.mock.timers.enable({ apis: ["setTimeout"] });
  let attempts = 0;
  const states: unknown[] = [];
  restoreSession(async () => {
    if (++attempts === 1) throw { kind: "rateLimited" };
    return viewer;
  }, (me) => states.push(me), () => states.push("pending"));
  await Promise.resolve();
  t.mock.timers.tick(29_999);
  assert.equal(attempts, 1);
  t.mock.timers.tick(1);
  await Promise.resolve();
  assert.deepEqual(states, ["pending", viewer]);
});

test("sign-out while checking never restores the old account, including after an online event", async () => {
  const pending = Promise.withResolvers<typeof viewer>();
  const states: unknown[] = [];
  const restore = restoreSession(() => pending.promise, (me) => states.push(me), () => states.push("pending"));
  restore.cancel();
  pending.resolve(viewer);
  await restore.retry();
  assert.deepEqual(states, []);
});

test("offline startup and manual retry coalesce; a confirmed guest stops retries", async (t) => {
  t.mock.timers.enable({ apis: ["setTimeout"] });
  let attempts = 0;
  const states: unknown[] = [];
  const restore = restoreSession(async () => {
    if (++attempts === 1) throw { kind: "network" };
    return null;
  }, (me) => states.push(me), () => states.push("pending"));
  await Promise.resolve();
  await Promise.all([restore.retry(), restore.retry()]);
  t.mock.timers.tick(120_000);
  assert.equal(attempts, 2);
  assert.deepEqual(states, ["pending", null]);
});

test("update restores the selected tab without adding Home, rejects foreign versions and invalid routes", () => {
  const saved = { version: "0.2.0", routes: [{ name: "following" }, { name: "channel", slug: "a_b" }], active: 1 };
  assert.deepEqual(readHandoff(saved, saved.version, 12), saved);
  assert.equal(readHandoff(saved, "0.1.0", 12), null);
  assert.equal(readHandoff(saved, saved.version, 1), null);
  assert.equal(readHandoff({ ...saved, active: 2 }, saved.version, 12), null);
  assert.equal(readHandoff({ ...saved, active: 0, routes: [{ name: "channel", slug: "../../x" }] }, saved.version, 12), null);
});
