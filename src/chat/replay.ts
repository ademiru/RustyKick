import type { ChatMessage } from "../api/types";
import type { ApiError } from "../api/commands";
import type { Row } from "../state/chat";

/** Kick advances start_time by five seconds even if the previous page was empty. */
export const PAGE_MS = 5000;
export const KEEP_PAGES = 12;
export type TimedRow = Extract<Row, { kind: "msg" }> & { time: number };

export function replayPage(messages: ChatMessage[], start: number): TimedRow[] {
  return messages.map((m, i) => ({ kind: "msg", id: m.id, m, odd: i % 2 === 1, time: Date.parse(m.at) - start }));
}

export type ReplayPages = Map<number, TimedRow[] | ApiError>;

/** A seek can leave holes in the cache. Only join contiguous pages; keep enough past rows for the whole current page. */
export function replayTimeline(pages: ReplayPages, page: number, limit: number): TimedRow[] {
  const rows: TimedRow[] = [];
  const seen = new Set<string>();
  let past = 0;
  for (let p = page; p >= 0 && p > page - KEEP_PAGES && past < limit; p--) {
    const batch = pages.get(p);
    if (!Array.isArray(batch)) {
      if (p === page) continue;
      break;
    }
    for (let i = batch.length - 1; i >= 0 && past < limit; i--) {
      const row = batch[i];
      if (row.time < 0 || seen.has(row.id)) continue;
      seen.add(row.id);
      rows.push(row);
      if (p !== page) past++;
    }
  }
  return rows.reverse();
}

/** Exclusive end of the visible slice, including all messages tied at the playhead. */
export function replayEnd(rows: TimedRow[], position: number) {
  let lo = 0, hi = rows.length;
  while (lo < hi) {
    const mid = (lo + hi) >>> 1;
    if (rows[mid].time <= position) lo = mid + 1;
    else hi = mid;
  }
  return lo;
}
