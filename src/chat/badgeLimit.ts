/** Badges that say who is speaking; these stay when a row is shortened. */
const TELLING = ["broadcaster", "moderator", "staff", "vip", "verified", "og", "founder", "subscriber", "level", "sub_gifter"];
const rank = (type: string) => {
  const i = TELLING.indexOf(type);
  return i < 0 ? TELLING.length : i;
};

/**
 * Splits badges into the ones shown and the ones behind "+N", both in Kick's order.
 * 0 is no limit. One badge over is shown: "+1" would take the same room.
 */
export function splitBadges<T extends { type: string }>(badges: readonly T[], limit: number): { shown: readonly T[]; more: readonly T[] } {
  if (!limit || badges.length <= limit + 1) return { shown: badges, more: [] };
  const kept = new Set([...badges].sort((a, b) => rank(a.type) - rank(b.type)).slice(0, limit));
  return { shown: badges.filter((b) => kept.has(b)), more: badges.filter((b) => !kept.has(b)) };
}
