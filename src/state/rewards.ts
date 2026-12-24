import { api } from "../api/commands";
import type { Challenge } from "../api/types";
import { t } from "../lib/i18n";
import { useQuery } from "../lib/query";
import { useStore } from "../lib/store";
import { useMe } from "./auth";
import { chestKey, type ChestResult } from "./chestHistory";
import { reveals } from "./chests";

const none: ChestResult[] = [];

/** Everything the reward surfaces read, keyed per account so a sign-out never shows another's. */
export function useRewards() {
  const me = useMe();
  const id = me?.id;
  const challenges = useQuery(id ? `challenges:${id}` : null, api.challenges, 2 * 60_000);
  const drops = useQuery(id ? `drops:${id}` : null, api.drops, 5 * 60_000);
  const history = useStore(reveals, (s) => s.id === id ? s.history : none);
  /** Full and not opened yet. */
  const ready = (challenges.data ?? []).filter((c) => c.status === "claimable" && !history.some((r) => r.key === chestKey(c)));
  const readyDrops = drops.data?.reduce((n, c) => n + c.rewards.filter((r) => r.progress >= 1 && !r.claimed).length, 0) ?? 0;
  return { me, challenges, drops, claimable: ready.length + readyDrops, ready, readyDrops, history };
}

/** Kick can run two chests of a kind at once; then only its own name tells them apart. */
export function chestName(c: Challenge, all: readonly Challenge[]) {
  const kind = c.recurrence === "daily" ? t("Daily chest", "Günlük sandık") : c.recurrence === "weekly" ? t("Weekly chest", "Haftalık sandık") : null;
  return kind && all.filter((o) => o.recurrence === c.recurrence).length === 1 ? kind : c.name;
}
