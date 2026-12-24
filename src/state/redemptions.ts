import { api } from "../api/commands";
import type { RedemptionList } from "../api/types";
import { t } from "../lib/i18n";
import { invalidate, updateQueryData, useQuery } from "../lib/query";
import { createStore } from "../lib/store";
import { handleSessionError } from "./auth";
import { toast } from "./toasts";

const keyOf = (slug: string) => `redemptions:${slug}`;
/** Being decided, and decided: a list read before Kick caught up must not bring a request back. */
const decided = createStore<{ busy: ReadonlySet<string>; gone: ReadonlySet<string> }>({ busy: new Set(), gone: new Set() });
export { decided };

export const useRedemptions = (slug: string | null) =>
  useQuery<RedemptionList>(slug && keyOf(slug), () => api.redemptions(slug!), 15_000);

const REFRESH_AFTER = 1500;
const timers = new Map<string, number>();
/** A reward was redeemed. A busy channel sees several a second; they share one read. */
export function redemptionSeen(slug: string) {
  if (timers.has(slug)) return;
  timers.set(slug, window.setTimeout(() => {
    timers.delete(slug);
    invalidate(keyOf(slug));
  }, REFRESH_AFTER));
}

export async function decide(slug: string, all: string[], accept: boolean) {
  const { busy } = decided.get();
  const ids = all.filter((id) => !busy.has(id)).slice(0, 100);
  if (!ids.length) return;
  decided.set((s) => ({ busy: new Set([...s.busy, ...ids]) }));
  try {
    const failed = new Set(await api.decideRedemptions(slug, ids, accept));
    const done = new Set(ids.filter((id) => !failed.has(id)));
    decided.set((s) => ({ gone: new Set([...s.gone, ...done]) }));
    updateQueryData<RedemptionList>(keyOf(slug), (list) => ({ ...list, items: list.items.filter((r) => !done.has(r.id)) }));
    if (failed.size) toast(t(`Kick didn't settle ${failed.size} of ${ids.length} requests`, `Kick ${ids.length} talepten ${failed.size} tanesini işlemedi`));
  } catch (e) {
    handleSessionError(e, accept ? t("Couldn't accept", "Onaylanamadı") : t("Couldn't reject", "Reddedilemedi"));
  } finally {
    decided.set((s) => ({ busy: new Set([...s.busy].filter((id) => !ids.includes(id))) }));
    redemptionSeen(slug);
  }
}
