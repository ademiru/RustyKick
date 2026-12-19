import { useCallback, useEffect, useMemo, useState } from "react";
import { api, toApiError, type ApiError } from "../api/commands";
import type { LiveCard } from "../api/types";
import { useQuery } from "../lib/query";
import { useStore } from "../lib/store";
import { useFollowed } from "../pages/shared";
import { useVisible } from "../state/library";
import { exhausted, histogram, inRange, matchesRest, needsAll, sortStreams, viewersOf, type Context, type StreamFilters } from "./filters";
import { averageViewers, browse, noteViewers } from "./state";

function useLanguageParam(langs: string[]) {
  return useMemo(() => langs.length > 1 ? [...langs].sort().join(",") : langs[0] ?? "", [langs]);
}

/** Home and sidebar suggestions share the same page, regardless of selection order. */
export function useDiscoveryStreams(enabled = true) {
  const langs = useStore(browse, (s) => s.streamFilters.langs);
  const language = useLanguageParam(langs);
  const streams = useQuery(
    enabled ? `livestreams::${language}` : null,
    () => api.livestreams({ language: language || undefined }),
    60_000,
  );
  const visible = useVisible();
  const items = useMemo(() => streams.data?.items.filter((card) =>
    visible.channel(card) && (!langs.length || (card.language && langs.includes(card.language))),
  ), [streams.data, visible, langs]);
  return { langs, items, loading: streams.loading, error: streams.error, reload: streams.reload };
}

/** Reading stops after about a thousand streams; Kick failed to answer beyond that. */
const MAX_PAGES = 10;
/** Pages are read one after another with a pause, so filtering never floods Kick. */
const PAGE_GAP_MS = 300;
const STEP = 48;

type Pool = { items: LiveCard[]; cursor: string | null; pages: number };
const EMPTY: Pool = { items: [], cursor: null, pages: 0 };

/** Live streams of a category with the filters applied; reads further pages only while more matches are wanted. */
export function useStreams(category: string, f: StreamFilters, query: string) {
  const language = useLanguageParam(f.langs);
  const key = `${category}|${language}`;
  const [pool, setPool] = useState<Pool & { key: string }>({ ...EMPTY, key });
  const [error, setError] = useState<ApiError | null>(null);
  const [want, setWant] = useState(STEP);
  const { items, cursor, pages } = pool.key === key ? pool : EMPTY;

  const visible = useVisible();
  const follows = useFollowed().data;
  const ctx = useMemo<Context>(
    () => ({ now: Date.now(), query, followed: new Set((follows ?? []).map((c) => c.slug)), average: averageViewers }),
    // Ages are judged when the list or the question changes, not on every tick.
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [query, follows, items],
  );
  const rest = useMemo(() => items.filter((s) => visible.channel({ slug: s.slug }) && matchesRest(s, f, ctx)), [items, f, ctx, visible]);
  const matched = useMemo(() => sortStreams(rest.filter((s) => inRange(s, f, ctx)), f, ctx), [rest, f, ctx]);
  const buckets = useMemo(() => histogram(rest.filter((s) => !s.viewersHidden).map((s) => viewersOf(s, f, ctx))), [rest, f, ctx]);

  useEffect(() => {
    setWant(STEP);
    setError(null);
  }, [key, f, query]);

  const ended = pages > 0 && (!cursor || pages >= MAX_PAGES || exhausted(items[items.length - 1], f));
  const reading = !ended && !error && (pages === 0 || needsAll(f) || matched.length < want);

  useEffect(() => {
    if (!reading) return;
    let gone = false;
    const id = window.setTimeout(
      () => {
        api
          .livestreams({ category, language: language || undefined, cursor: cursor ?? undefined })
          .then((page) => {
            if (gone) return;
            noteViewers(page.items);
            setPool((prev) => {
              const base = prev.key === key ? prev : EMPTY;
              const seen = new Set(base.items.map((c) => c.slug));
              return {
                key,
                items: [...base.items, ...page.items.filter((c) => {
                  if (seen.has(c.slug)) return false;
                  seen.add(c.slug);
                  return true;
                })],
                cursor: page.nextCursor === cursor ? null : page.nextCursor,
                pages: base.pages + 1,
              };
            });
          })
          .catch((e: unknown) => !gone && setError(toApiError(e)));
      },
      pages ? PAGE_GAP_MS : 0,
    );
    return () => {
      gone = true;
      window.clearTimeout(id);
    };
  }, [reading, key, category, language, cursor, pages]);

  const more = useCallback(() => setWant((w) => (w <= matched.length ? w + STEP : w)), [matched.length]);

  return {
    shown: matched.slice(0, want),
    matched: matched.length,
    /** Streams read so far, before filtering. */
    read: items.length,
    /** Nothing further will be read for these filters. */
    complete: ended,
    loading: reading,
    error,
    buckets,
    sample: items[0] ?? null,
    more,
    retry: () => setError(null),
  };
}
export type Streams = ReturnType<typeof useStreams>;
