import { api } from "../api/commands";
import type { Channel, FollowedChannel } from "../api/types";
import { t } from "../lib/i18n";
import { createStore, useStore } from "../lib/store";
import { fetchQuery } from "../lib/query";
import { auth } from "./auth";
import { addNote } from "./inbox";
import { library } from "./library";
import { notificationsQuiet } from "./notifications";
import { navigate } from "./router";
import { toast } from "./toasts";

export type LiveInfo = { live: boolean; viewers: number; title: string | null };

/** Last known live state per channel slug, fed by followed_list, channel_get and polling. */
export const liveStatus = createStore({ map: {} as Record<string, LiveInfo> });

function record(entries: [string, LiveInfo][]) {
  const map = { ...liveStatus.get().map };
  const { bells } = library.get();
  for (const [slug, info] of entries) {
    const before = map[slug];
    map[slug] = info;
    const bell = bells.find((b) => b.slug === slug);
    if (bell && before && !before.live && info.live) {
      const now = Date.now();
      // Quiet hours silence the toast; the inbox still has it in the morning.
      addNote({ id: `live:${slug}:${Math.floor(now / 1_800_000)}`, kind: "live", title: t(`${bell.name} is live`, `${bell.name} yayında`), text: info.title, slug, image: bell.avatar }, now);
      if (!notificationsQuiet()) toast(
        t(`${bell.name} is live`, `${bell.name} yayında`),
        { label: t("Watch", "İzle"), run: () => navigate({ name: "channel", slug }) },
        8000,
      );
    }
  }
  liveStatus.set({ map });
}

export function noteChannel(c: Channel) {
  record([[c.slug, { live: !!c.live, viewers: c.live?.viewers ?? 0, title: c.live?.title ?? null }]]);
}

export function noteFollowed(list: FollowedChannel[]) {
  record(list.map((f) => [f.slug, { live: !!f.live, viewers: f.live?.viewers ?? 0, title: f.live?.title ?? null }]));
}

export function fetchFollowed(): Promise<FollowedChannel[]> {
  return loadFollowed();
}

function loadFollowed(isCurrent?: () => boolean): Promise<FollowedChannel[]> {
  const me = auth.get().me;
  if (!me) return Promise.resolve([]);
  return fetchQuery(`followed:${me.id}`, api.followedList).then((list) => {
    if (!isCurrent || isCurrent()) noteFollowed(list);
    return list;
  });
}

async function poll(isCurrent: () => boolean) {
  const followed = await loadFollowed(isCurrent).catch(() => [] as FollowedChannel[]);
  if (!isCurrent()) return;
  const covered = new Set(followed.map((f) => f.slug));
  const { pinned, bells } = library.get();
  const slugs = [...new Set([...pinned, ...bells].map((c) => c.slug))].filter((s) => !covered.has(s));
  for (const slug of slugs.slice(0, 24)) {
    if (!isCurrent()) return;
    try {
      const channel = await fetchQuery(`channel:${slug}`, () => api.channelGet(slug));
      if (isCurrent()) noteChannel(channel);
    } catch {
      // A single unreachable channel must not stop the others; it is retried next round.
    }
  }
}

/** Polls live state of followed, pinned and bell channels every 90 s. */
export function initLiveWatch(): () => void {
  let timer = 0;
  let generation = 0;
  const stop = () => {
    generation++;
    window.clearTimeout(timer);
  };
  const start = () => {
    const current = generation;
    const isCurrent = () => current === generation;
    const loop = () => {
      poll(isCurrent).finally(() => {
        if (isCurrent()) timer = window.setTimeout(loop, 90_000);
      });
    };
    loop();
  };
  start();
  let lastMe = auth.get().me?.id;
  const unsubAuth = auth.subscribe(() => {
    const id = auth.get().me?.id;
    if (id !== lastMe) {
      lastMe = id;
      stop();
      start();
    }
  });
  return () => {
    stop();
    unsubAuth();
  };
}

export function useLiveInfo(slug: string): LiveInfo | undefined {
  return useStore(liveStatus, (s) => s.map[slug]);
}
