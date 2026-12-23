import { api } from "../api/commands";
import { createStore, useStore } from "../lib/store";
import { useEffect } from "react";

type Title = { title: string; author: string | null };

/** Names of song links; null is a link that has none. Asked for a few at a time, once each. */
const titles = createStore({ known: new Map<string, Title | null>() });
const MAX_KNOWN = 600;
const PARALLEL = 3;
const asked = new Set<string>();
const waiting: string[] = [];
let running = 0;

function next() {
  while (running < PARALLEL && waiting.length) {
    const url = waiting.shift()!;
    running++;
    void api.linkTitle(url).catch(() => null).then((title) => {
      running--;
      const known = new Map(titles.get().known).set(url, title);
      if (known.size > MAX_KNOWN) {
        const oldest = known.keys().next().value!;
        known.delete(oldest);
        asked.delete(oldest);
      }
      titles.set({ known });
      next();
    });
  }
}

const HAS_TITLE = /^https?:\/\/(?:(?:www\.|m\.|music\.)?youtube\.com|(?:www\.)?youtu\.be|open\.spotify\.com|(?:on\.|m\.|www\.)?soundcloud\.com)\//i;

/** The song's name once known. `wanted` keeps a long queue from asking for all of them at once. */
export function useLinkTitle(url: string | null, wanted: boolean): Title | null {
  useEffect(() => {
    if (!url || !wanted || asked.has(url) || !HAS_TITLE.test(url)) return;
    asked.add(url);
    waiting.push(url);
    next();
  }, [url, wanted]);
  return useStore(titles, (s) => (url ? s.known.get(url) ?? null : null));
}
