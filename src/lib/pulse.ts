/**
 * How busy each of `n` equal slices between `from` and `to` was, 0..1. `times` are milliseconds in
 * roughly rising order. Chat stamps whole seconds, so counts spread over about a second to either side.
 */
export function pulse(times: readonly number[], from: number, to: number, n: number): number[] {
  const slice = (to - from) / n;
  if (n < 1 || slice <= 0) return [];
  const reach = Math.max(1, Math.round(1200 / slice));
  const out = new Array<number>(n).fill(0);
  // Newest last: stop once well before the window. A little disorder in arrival is normal.
  for (let i = times.length - 1; i >= 0 && times[i] > from - 5_000; i--) {
    const at = Math.floor((times[i] - from) / slice);
    for (let k = Math.max(0, at - reach); k <= Math.min(n - 1, at + reach); k++) out[k] += 1 - Math.abs(k - at) / (reach + 1);
  }
  // A lone message must not look like an uproar: under two a second the wave stays low.
  const peak = Math.max(...out, 2.4);
  return out.map((v) => v / peak);
}
