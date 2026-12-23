import { api, toApiError } from "../api/commands";
import type { Challenge, InventoryItem, Prize } from "../api/types";
import { t } from "../lib/i18n";
import { invalidate } from "../lib/query";
import { createStore } from "../lib/store";
import { auth } from "./auth";
import { addNote } from "./inbox";
import { chestKey, readHistory, recordResult, withInventory, writeHistory, type ChestResult } from "./chestHistory";

type Queued = { result: ChestResult; roulette: Prize[] };
function account(id?: number) {
  return { id, history: id ? readHistory(id) : [], queue: [] as Queued[], refused: new Set<string>(), focusHistory: false };
}

export const reveals = createStore(account(auth.get().me?.id));
auth.subscribe(() => {
  const id = auth.get().me?.id;
  if (id !== reveals.get().id) reveals.set(account(id));
});

export function nextReveal(entry: Queued) {
  const { queue } = reveals.get();
  if (queue[0] === entry) reveals.set({ queue: queue.slice(1) });
}

export const refreshRewards = (id: number) =>
  ["challenges", "drops", "streak", "inventory", "level"].forEach((k) => invalidate(`${k}:${id}`));

/** Backfill already opened chests without replaying them. Kick can report the winner after the POST. */
export function syncResults(userId: number, list: Challenge[]) {
  const state = reveals.get();
  if (state.id !== userId) return;
  let history = state.history;
  for (const c of list) {
    if (c.status === "claimed") history = recordResult(history, c, c.won, Date.now());
  }
  if (history === state.history) return;
  writeHistory(userId, history);
  reveals.set({ history });
}

export function matchInventory(userId: number, inventory: InventoryItem[]) {
  const state = reveals.get();
  if (state.id !== userId) return;
  const history = withInventory(state.history, inventory);
  if (history === state.history) return;
  writeHistory(userId, history);
  reveals.set({ history });
}

const opening = new Set<string>();

/** Both manual and automatic claims take the same lock and consult the persisted receipt. */
export async function openChest(c: Challenge, userId: number) {
  const key = chestKey(c);
  const lock = `${userId}:${key}`;
  const state = reveals.get();
  if (state.id !== userId || c.status !== "claimable" || opening.has(lock) || state.history.some((r) => r.key === key)) return;
  opening.add(lock);
  try {
    const { winner, roulette } = await api.claimChallenge(c.id);
    const current = reveals.get();
    if (current.id !== userId) return;
    const history = recordResult(current.history, c, winner, Date.now());
    const result = history.find((r) => r.key === key);
    writeHistory(userId, history);
    reveals.set({ history, queue: result ? [...current.queue, { result, roulette }] : current.queue });
    if (winner) addNote({ id: `reward:${lock}`, kind: "reward", title: winner.name || t("New reward", "Yeni ödül"), text: c.name, slug: null, image: winner.thumbnail ?? winner.card });
    refreshRewards(userId);
    invalidate("emotes:");
  } catch (e) {
    if (reveals.get().id === userId) throw e;
  } finally {
    opening.delete(lock);
  }
}

/**
 * Opens every finished chest. `retry`: something passing got in the way (the network, a rate limit,
 * a session being checked), so try again soon. `stuck`: Kick turned a chest down, which pauses only
 * the automatic attempts for it. A person may still retry.
 */
export async function openReadyChests(list: Challenge[], userId: number): Promise<{ stuck: boolean; retry: boolean }> {
  const { refused } = reveals.get();
  let stuck = false;
  let retry = false;
  for (const c of list) {
    if (reveals.get().id !== userId || reveals.get().refused !== refused) return { stuck: false, retry: false };
    const key = chestKey(c);
    if (c.status !== "claimable" || refused.has(key)) continue;
    try {
      await openChest(c, userId);
    } catch (e) {
      const { kind } = toApiError(e);
      if (kind === "invalid" || kind === "notFound") {
        refused.add(key);
        stuck = true;
      } else {
        // One chest's trouble must not keep the others closed.
        retry = true;
      }
    }
  }
  return reveals.get().refused === refused ? { stuck, retry } : { stuck: false, retry: false };
}
