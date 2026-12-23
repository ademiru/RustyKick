/** Case, accents and the Turkish dotless ı must not decide whether something is found. */
export const fold = (s: string) =>
  s.toLocaleLowerCase("tr").normalize("NFD").replace(/\p{M}/gu, "").replace(/ı/g, "i").trim();

/** 0 is the best match, null is none: the start of the text, the start of a word, anywhere inside. */
export function rank(text: string, query: string): number | null {
  const at = fold(text).indexOf(query);
  if (at < 0) return null;
  if (at === 0) return 0;
  return /[\s_-]/.test(fold(text)[at - 1]) ? 1 : 2;
}

/** The items any of whose names match, best first; equal matches keep their order. */
export function best<T>(items: readonly T[], names: (item: T) => readonly string[], query: string, max: number): T[] {
  const q = fold(query);
  if (!q) return [];
  const found: { item: T; score: number }[] = [];
  for (const item of items) {
    let score: number | null = null;
    for (const name of names(item)) {
      const r = rank(name, q);
      if (r !== null && (score === null || r < score)) score = r;
    }
    if (score !== null) found.push({ item, score });
  }
  return found.sort((a, b) => a.score - b.score).slice(0, max).map((f) => f.item);
}
