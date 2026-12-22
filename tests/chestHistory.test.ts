import assert from "node:assert/strict";
import { test } from "node:test";
import type { Challenge, InventoryItem, Prize } from "../src/api/types.ts";
import { readHistory, recordResult, withInventory, writeHistory } from "../src/state/chestHistory.ts";

const daily: Challenge = {
  id: "daily", name: "Daily", status: "claimed", description: "", progress: 60, threshold: 60, recurrence: "daily",
  endsAt: "2026-12-20T00:00:00Z", claimedAt: null, featured: false, animation: null, won: null,
};
const prize: Prize = { id: "wave", name: null, kind: null, thumbnail: null, card: null, rarity: null };
const item: InventoryItem = { ...prize, name: "Wave", kind: "emote", rarity: "rare", source: null, new: true };

test("later readings fill the same chest without awarding another new item or losing the prize", () => {
  const unknown = recordResult([], daily, null, 100);
  assert.equal(withInventory(unknown, [item])[0].winner, null);
  const opened = recordResult(unknown, daily, prize, 200);
  assert.equal(withInventory(opened, [{ ...item, id: "other" }])[0].winner?.name, null);
  const named = withInventory(opened, [item]);
  assert.equal(named.length, 1);
  assert.equal(named[0].at, 100);
  assert.equal(named[0].winner?.name, "Wave");
  assert.equal(recordResult(named, daily, null, 300)[0].winner?.rarity, "rare");
});

test("reset windows are separate; results use Kick's claim timestamp and keep the latest 60", () => {
  let rows = recordResult([], daily, prize, 10);
  for (let i = 1; i <= 60; i++) {
    const claimedAt = new Date(1000 * i).toISOString();
    rows = recordResult(rows, { ...daily, endsAt: new Date(1000 * i + 100).toISOString(), claimedAt }, null, 123456);
  }
  assert.equal(rows.length, 60);
  assert.equal(rows[0].at, 60000);
  assert.equal(rows.at(-1)?.at, 1000);
  assert.ok(rows.every((r) => !r.winner));
});

test("only the originating account restores a chest, and invalid stored prizes are discarded", (t) => {
  const data = new Map<string, string>();
  const previous = Object.getOwnPropertyDescriptor(globalThis, "localStorage");
  Object.defineProperty(globalThis, "localStorage", { configurable: true, value: {
    getItem: (key: string) => data.get(key) ?? null,
    setItem: (key: string, value: string) => data.set(key, value),
  } });
  t.after(() => {
    if (previous) Object.defineProperty(globalThis, "localStorage", previous);
    else Reflect.deleteProperty(globalThis, "localStorage");
  });
  const rows = recordResult([], daily, prize, 100);
  writeHistory(1, rows);
  assert.deepEqual(readHistory(2), []);
  assert.deepEqual(readHistory(1), rows);
  writeHistory(1, recordResult([], daily, { ...prize, id: "0000-0000" }, 100));
  assert.deepEqual(readHistory(1), []);
});
