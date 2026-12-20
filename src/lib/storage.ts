const PREFIX = "kicik.";

export function load<T>(key: string, fallback: T, valid: (v: unknown) => v is T): T {
  try {
    const raw = localStorage.getItem(PREFIX + key);
    if (raw === null) return fallback;
    const parsed: unknown = JSON.parse(raw);
    return valid(parsed) ? parsed : fallback;
  } catch {
    return fallback;
  }
}

export function save(key: string, value: unknown): void {
  try {
    localStorage.setItem(PREFIX + key, JSON.stringify(value));
  } catch {
    // Storage full or unavailable: local preferences are best-effort by nature.
  }
}

/** Forgets every key that starts with `prefix`. */
export function forget(prefix: string): void {
  for (const key of Object.keys(localStorage)) if (key.startsWith(PREFIX + prefix)) localStorage.removeItem(key);
}

export const isBool = (v: unknown): v is boolean => typeof v === "boolean";
export const isNum = (v: unknown): v is number => typeof v === "number" && Number.isFinite(v);
export const isStr = (v: unknown): v is string => typeof v === "string";
export const isObj = (v: unknown): v is Record<string, unknown> =>
  typeof v === "object" && v !== null && !Array.isArray(v);
export const arrayOf =
  <T,>(item: (v: unknown) => v is T) =>
  (v: unknown): v is T[] =>
    Array.isArray(v) && v.every(item);

/** Writes every changed top-level key of a store back to localStorage under the same key. */
export function persist<S extends object>(store: { get(): S; subscribe(fn: () => void): () => void }) {
  let prev = store.get();
  store.subscribe(() => {
    const next = store.get();
    for (const k of Object.keys(next) as (keyof S & string)[]) {
      if (next[k] !== prev[k]) save(k, next[k]);
    }
    prev = next;
  });
}
