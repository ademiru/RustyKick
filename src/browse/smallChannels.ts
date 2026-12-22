import type { LiveCard } from "../api/types";
import { inRange, matchesRest, sortStreams, type Context, type StreamFilters } from "./filters.ts";

export const SMALL_AUDIENCE = 100;

/** Never infer audience size from a hidden count or an average. Filters still apply independently. */
export function smallChannels(
  items: LiveCard[],
  filters: StreamFilters,
  ctx: Context,
  visible: (card: LiveCard) => boolean,
  shown: LiveCard[],
) {
  const seen = new Set(shown.map((card) => card.slug));
  const matches = items.filter((card) => {
    if (seen.has(card.slug) || card.viewersHidden || card.viewers > SMALL_AUDIENCE || !visible(card)) return false;
    if (filters.langs.length && (!card.language || !filters.langs.includes(card.language))) return false;
    if (!inRange(card, filters, ctx) || !matchesRest(card, filters, ctx)) return false;
    seen.add(card.slug);
    return true;
  });
  const active = matches.filter((card) => card.viewers > 0);
  return sortStreams(active.length ? active : matches, filters, ctx).slice(0, 12);
}
