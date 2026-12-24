import { api, toApiError } from "../api/commands";
import type { Challenge, InventoryItem, Prize } from "../api/types";
import { t } from "../lib/i18n";
import { invalidate } from "../lib/query";
import { createStore } from "../lib/store";
import { auth, handleSessionError } from "./auth";
import { addNote, removeNote } from "./inbox";
import { chestKey, readHistory, recordResult, withInventory, writeHistory, type ChestResult } from "./chestHistory";

type Queued = { result: ChestResult; roulette: Prize[] };
function account(id?: number) {
  return { id, history: id ? readHistory(id) : [], queue: [] as Queued[], refused: new Set<string>(),
    /** Turned down by Kick when opened automatically: now it is up to the viewer. */
    stuck: new Set<string>() as ReadonlySet<string>, focusHistory: false };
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
  // Opened somewhere else, so nothing is waiting any more.
  for (const c of list) if (c.status === "claimed") removeNote(readyNote(userId, c));
}

export function matchInventory(userId: number, inventory: InventoryItem[]) {
  const state = reveals.get();
  if (state.id !== userId) return;
  const history = withInventory(state.history, inventory);
  if (history === state.history) return;
  writeHistory(userId, history);
  reveals.set({ history });
}

/** Chests being opened right now, by hand or not. */
export const opening = createStore({ keys: new Set<string>() as ReadonlySet<string> });
const readyNote = (userId: number, c: Challenge) => `ready:${userId}:${chestKey(c)}`;

/** Kept in the notifications until it is opened, for whoever missed the card. */
export const noteReady = (c: Challenge, userId: number, name: string) =>
  addNote({ id: readyNote(userId, c), kind: "reward", title: t(`${name} is full`, `${name} doldu`), text: t("Open it to see your prize", "Ödülünü görmek için aç"), slug: null, image: null });

/** Both manual and automatic claims take the same lock and consult the persisted receipt. */
export async function openChest(c: Challenge, userId: number) {
  const key = chestKey(c);
  const lock = `${userId}:${key}`;
  const state = reveals.get();
  if (state.id !== userId || c.status !== "claimable" || opening.get().keys.has(lock) || state.history.some((r) => r.key === key)) return;
  opening.set((s) => ({ keys: new Set([...s.keys, lock]) }));
  try {
    const { winner, roulette } = await api.claimChallenge(c.id);
    const current = reveals.get();
    if (current.id !== userId) return;
    const history = recordResult(current.history, c, winner, Date.now());
    const result = history.find((r) => r.key === key);
    writeHistory(userId, history);
    removeNote(readyNote(userId, c));
    reveals.set({ history, queue: result ? [...current.queue, { result, roulette }] : current.queue });
    if (winner) addNote({ id: `reward:${lock}`, kind: "reward", title: winner.name || t("New reward", "Yeni ödül"), text: c.name, slug: null, image: winner.thumbnail ?? winner.card });
    refreshRewards(userId);
    invalidate("emotes:");
  } catch (e) {
    if (reveals.get().id === userId) throw e;
  } finally {
    opening.set((s) => ({ keys: new Set([...s.keys].filter((k) => k !== lock)) }));
  }
}

/** The viewer's own press. Tells what went wrong, and reads the chests again when Kick no longer has this one. */
export async function openByHand(c: Challenge, userId: number) {
  try {
    await openChest(c, userId);
  } catch (e) {
    handleSessionError(e, t("Couldn’t open the chest", "Sandık açılamadı"));
    refreshRewards(userId);
  }
}

/**
 * Opens every finished chest. True when something passing got in the way (the network, a rate limit,
 * a session being checked), so try again soon. A chest Kick turns down becomes `stuck`: only the
 * automatic attempts for it stop, and the viewer is asked to open it.
 */
export async function openReadyChests(list: Challenge[], userId: number): Promise<boolean> {
  const { refused } = reveals.get();
  let retry = false;
  for (const c of list) {
    if (reveals.get().id !== userId || reveals.get().refused !== refused) return false;
    const key = chestKey(c);
    if (c.status !== "claimable" || refused.has(key)) continue;
    try {
      await openChest(c, userId);
    } catch (e) {
      const { kind } = toApiError(e);
      if (kind === "invalid" || kind === "notFound") {
        refused.add(key);
        reveals.set((s) => ({ stuck: new Set([...s.stuck, key]) }));
      } else {
        // One chest's trouble must not keep the others closed.
        retry = true;
      }
    }
  }
  return reveals.get().refused === refused && retry;
}
