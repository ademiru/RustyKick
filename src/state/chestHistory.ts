import type { Challenge, InventoryItem, Prize } from "../api/types";
import { arrayOf, isNum, isObj, isStr, load, save } from "../lib/storage.ts";

export type ChestResult = { key: string; chest: string; at: number; winner: Prize | null };
export const chestKey = (c: Challenge) => `${c.id}:${c.endsAt ?? ""}`;
const limit = 60;
const nullable = (v: unknown) => v === null || isStr(v);
const image = (v: unknown) => v === null || (isStr(v) && v.startsWith("https://"));
const validResult = (v: unknown): v is ChestResult => {
  if (!isObj(v) || !isStr(v.key) || !isStr(v.chest) || !isNum(v.at) || !Number.isFinite(new Date(v.at).getTime())) return false;
  const p = v.winner;
  return p === null || (isObj(p) && isStr(p.id) && /[^0-]/.test(p.id) && nullable(p.name) && nullable(p.kind) &&
    nullable(p.rarity) && image(p.card) && image(p.thumbnail));
};

export const readHistory = (id: number) => load(`chests.${id}`, [], arrayOf(validResult)).slice(0, limit);
export const writeHistory = (id: number, results: ChestResult[]) => save(`chests.${id}`, results);

/** An inventory item can describe a known winner, never select one. */
function describe(p: Prize, details?: Prize | InventoryItem): Prize {
  if (!details || p.id !== details.id) return p;
  const name = p.name || details.name || null;
  const kind = p.kind || details.kind || null;
  const rarity = p.rarity || details.rarity;
  const thumbnail = p.thumbnail ?? details.thumbnail;
  const card = p.card ?? ("card" in details ? details.card : null);
  return name === p.name && kind === p.kind && rarity === p.rarity && thumbnail === p.thumbnail && card === p.card
    ? p : { id: p.id, name, kind, rarity, thumbnail, card };
}

export function withInventory(history: ChestResult[], items: InventoryItem[]) {
  let next = history;
  for (const [i, row] of history.entries()) {
    const p = row.winner;
    if (!p || (p.name && p.kind && p.rarity && p.thumbnail)) continue;
    const winner = describe(p, items.find((item) => item.id === p.id));
    if (winner === p) continue;
    if (next === history) next = history.slice();
    next[i] = { ...row, winner };
  }
  return next;
}

/** Merge the claim and later challenge readings into one row per reset window. */
export function recordResult(history: ChestResult[], c: Challenge, winner: Prize | null, now: number) {
  const key = chestKey(c);
  const prev = history.find((r) => r.key === key);
  const at = (c.claimedAt && Date.parse(c.claimedAt)) || prev?.at || now;
  const prize = prev?.winner ? describe(prev.winner, winner ?? undefined) : winner;
  if (prev && prev.winner === prize && prev.at === at && prev.chest === c.name) return history;
  if (!prev && history.length >= limit && history[limit - 1].at >= at) return history;
  const rows = prev ? history.filter((r) => r !== prev) : history.slice();
  rows.unshift({ key, chest: c.name, at, winner: prize });
  rows.sort((a, b) => b.at - a.at);
  if (rows.length > limit) rows.pop();
  return rows;
}
