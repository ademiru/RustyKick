import { useCallback, useEffect, useRef, useState } from "react";
import { ApiError, toApiError } from "../api/commands";

type Entry = { data?: unknown; error?: ApiError; at: number; inflight?: Promise<unknown> };

const cache = new Map<string, Entry>();
const listeners = new Map<string, Set<() => void>>();
/** Last fetcher per key, so invalidation can refetch what is on screen. */
const fetchers = new Map<string, () => Promise<unknown>>();

function notify(key: string) {
  listeners.get(key)?.forEach((fn) => fn());
}

/** Fetches through the shared cache. Concurrent callers share one request. */
export function fetchQuery<T>(key: string, fn: () => Promise<T>): Promise<T> {
  const entry = cache.get(key);
  if (entry?.inflight) return entry.inflight as Promise<T>;
  const p = fn().then(
    (data) => {
      cache.set(key, { data, at: Date.now() });
      notify(key);
      return data;
    },
    (e: unknown) => {
      const error = toApiError(e);
      const prev = cache.get(key);
      cache.set(key, { data: prev?.data, error, at: Date.now() });
      notify(key);
      throw error;
    },
  );
  cache.set(key, { ...(entry ?? { at: 0 }), inflight: p });
  return p;
}

/** Updates cached data in place (optimistic updates); no-op when nothing is cached under `key`. */
export function updateQueryData<T>(key: string, update: (prev: T) => T) {
  const entry = cache.get(key);
  if (entry?.data === undefined) return;
  cache.set(key, { ...entry, data: update(entry.data as T) });
  notify(key);
}

/** Marks matching entries stale and refetches the ones currently rendered. */
export function invalidate(prefix: string) {
  for (const [key, e] of cache) {
    if (!key.startsWith(prefix)) continue;
    e.at = 0;
    const fn = fetchers.get(key);
    if (fn && listeners.get(key)?.size) fetchQuery(key, fn).catch(() => {});
  }
}

export type Query<T> = {
  data: T | undefined;
  error: ApiError | null;
  loading: boolean;
  reload: () => void;
};

/**
 * Stale-while-revalidate data hook keyed by string. `key === null` disables it.
 * Cached data renders immediately on revisit; it refetches when older than `staleMs`.
 */
export function useQuery<T>(key: string | null, fn: () => Promise<T>, staleMs = 30_000): Query<T> {
  const fnRef = useRef(fn);
  fnRef.current = fn;
  const [, force] = useState(0);
  const entry = key ? cache.get(key) : undefined;

  const run = useCallback(() => {
    if (!key) return;
    fetchQuery(key, () => fnRef.current()).catch(() => {});
  }, [key]);

  if (key) fetchers.set(key, () => fnRef.current());

  useEffect(() => {
    if (!key) return;
    let set = listeners.get(key);
    if (!set) listeners.set(key, (set = new Set()));
    const fn = () => force((n) => n + 1);
    set.add(fn);
    const e = cache.get(key);
    if (!e || (!e.inflight && Date.now() - e.at > staleMs)) run();
    return () => {
      set.delete(fn);
    };
  }, [key, run, staleMs]);

  return {
    data: entry?.data as T | undefined,
    error: entry && !entry.inflight && entry.error ? entry.error : null,
    loading: !!key && (!entry || (!!entry.inflight && entry.data === undefined)),
    reload: run,
  };
}
