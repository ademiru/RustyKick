import { useEffect, useMemo, useRef, useState } from "react";
import { api, toApiError, type ApiError } from "../api/commands";
import { useStore } from "../lib/store";
import { MAX_ROWS, type ChatState, type ReplaySource, type Row } from "../state/chat";
import { clock, usePlayer, video } from "../state/player";
import { KEEP_PAGES, PAGE_MS, replayEnd, replayPage, replayTimeline, type ReplayPages, type TimedRow } from "./replay";

/** The component is keyed by recording. A seek changes the requested pages, not the timebase. */
export function useReplay({ channel, vod }: ReplaySource) {
  const start = Date.parse(vod.startedAt);
  const available = Number.isFinite(start) && start > 0;
  const duration = usePlayer((s) => Math.round(s.duration * 1000));
  const playing = usePlayer((s) => s.phase === "playing");
  const elapsed = useStore(clock, (s) => Math.floor(s.t * 1000));
  const position = Math.max(0, duration > 0 ? Math.min(elapsed, duration) : elapsed);
  const page = Math.floor((duration && position === duration ? position - 1 : position) / PAGE_MS);
  const next = (page + 1) * PAGE_MS;
  const prefetch = playing && next - position <= PAGE_MS / 2 && (!duration || next < duration);
  const [pages, setPages] = useState<ReplayPages>(() => new Map());
  const pending = useRef(new Map<number, symbol>());
  const [held, hold] = useState<Row[] | null>(null);

  useEffect(() => {
    const requests = pending.current;
    const follow = () => hold(null);
    video.addEventListener("seeking", follow);
    return () => {
      video.removeEventListener("seeking", follow);
      requests.clear();
    };
  }, []);

  useEffect(() => {
    if (!available) return;
    const requests = pending.current;
    for (const p of requests.keys()) if (p < page - 1 || p > page + 1) requests.delete(p);

    const load = (p: number) => {
      if (p < 0 || pages.has(p) || requests.has(p)) return;
      const token = Symbol();
      requests.set(p, token);
      const finish = (result: TimedRow[] | ApiError) => {
        if (requests.get(p) !== token) return;
        requests.delete(p);
        setPages((old) => {
          const updated = new Map(old);
          updated.set(p, result);
          for (const key of updated.keys()) if (key <= p - KEEP_PAGES || key > p + 2) updated.delete(key);
          return updated;
        });
      };
      api.vodChat(channel.id, start + p * PAGE_MS).then(
        (messages) => finish(replayPage(messages, start)),
        (error: unknown) => finish(toApiError(error)),
      );
    };
    // Coalesce scrubber movement. Load the playhead first, then fill in context after a seek.
    const timer = window.setTimeout(() => {
      load(page);
      if (!Array.isArray(pages.get(page))) return;
      if (prefetch) load(page + 1);
      load(page - 1);
    }, 100);
    return () => window.clearTimeout(timer);
  }, [available, channel.id, start, page, prefetch, pages]);

  const timeline = useMemo(() => replayTimeline(pages, page, MAX_ROWS), [pages, page]);
  const end = replayEnd(timeline, position);
  const rows = useMemo(() => held ?? timeline.slice(Math.max(0, end - MAX_ROWS), end), [held, timeline, end]);
  const current = pages.get(page);
  const historyError = Array.isArray(current) ? null : current ?? null;
  const history: ChatState["history"] = historyError ? "error" : pages.has(page) ? "ready" : "loading";
  return {
    start, available, position, rows, history, historyError,
    retryChat: () => setPages((old) => {
      const updated = new Map(old);
      updated.delete(page);
      return updated;
    }),
    paused: held !== null,
    setPaused: (pause: boolean) => hold(pause ? rows : null),
  };
}
