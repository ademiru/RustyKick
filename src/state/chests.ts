import { api, toApiError } from "../api/commands";
import type { Challenge, Reveal } from "../api/types";
import { invalidate } from "../lib/query";
import { createStore } from "../lib/store";

/** Opened chests waiting to be shown in the corner, one after another. */
export const reveals = createStore<{ queue: Reveal[]; shown: number }>({ queue: [], shown: 0 });
export const nextReveal = () => reveals.set((s) => ({ queue: s.queue.slice(1), shown: s.shown + 1 }));

export const refreshRewards = (id: number) =>
  ["challenges", "drops", "streak", "inventory", "level"].forEach((k) => invalidate(`${k}:${id}`));

const opening = new Set<string>();

/** Opens one finished chest and lines up its prize. The same chest is never asked for twice at once. */
export async function openChest(c: Challenge, userId: number) {
  if (opening.has(c.id)) return;
  opening.add(c.id);
  try {
    const reveal = await api.claimChallenge(c.id);
    if (reveal.winner) reveals.set({ queue: [...reveals.get().queue, reveal] });
    refreshRewards(userId);
  } finally {
    opening.delete(c.id);
  }
}

/** Chests already opened or refused; a new window (a new day's chest) is a new chance. */
const settled = new Set<string>();

/** Opens every finished chest quietly. Returns whether one was refused and now needs a person. */
export async function openReadyChests(list: Challenge[], userId: number): Promise<boolean> {
  let stuck = false;
  for (const c of list) {
    const key = `${userId}:${c.id}:${c.endsAt}`;
    if (c.status !== "claimable" || settled.has(key)) continue;
    try {
      await openChest(c, userId);
      settled.add(key);
    } catch (e) {
      const { kind } = toApiError(e);
      // Connection trouble and limits pass; the next check tries again.
      if (kind === "network" || kind === "rateLimited" || kind === "internal") return stuck;
      settled.add(key);
      stuck = true;
    }
  }
  return stuck;
}
