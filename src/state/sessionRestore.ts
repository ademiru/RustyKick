import type { Me } from "../api/types";

/** A delayed status response must never overwrite a newer login or an explicit logout. */
export function restoreSession(
  check: () => Promise<Me | null>,
  apply: (me: Me | null) => void,
  unavailable: () => void,
) {
  let cancelled = false;
  let pending = false;
  let delay = 3000;
  let timer: ReturnType<typeof setTimeout> | undefined;
  const cancel = () => {
    cancelled = true;
    clearTimeout(timer);
  };
  const retry = async () => {
    if (pending || cancelled) return;
    clearTimeout(timer);
    pending = true;
    try {
      const me = await check();
      if (!cancelled) {
        cancel();
        apply(me);
      }
    } catch (err) {
      if (cancelled) return;
      unavailable();
      if (typeof err === "object" && err && "kind" in err && err.kind === "rateLimited") delay = Math.max(delay, 30_000);
      timer = setTimeout(retry, delay);
      delay = Math.min(delay * 2, 120_000);
    } finally {
      pending = false;
    }
  };
  void retry();
  return { retry, cancel };
}
