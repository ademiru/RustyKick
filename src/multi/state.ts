import { getCurrentWindow } from "@tauri-apps/api/window";
import type { Channel } from "../api/types";
import { t } from "../lib/i18n";
import { peekQuery } from "../lib/query";
import { arrayOf, load, save } from "../lib/storage";
import { createStore, useStore } from "../lib/store";
import { auth } from "../state/auth";
import { isChannelRef, type ChannelRef } from "../state/library";
import { player, playLive, stop } from "../state/player";
import { prefs } from "../state/prefs";
import { navigate } from "../state/router";
import { toast } from "../state/toasts";
import type { Layout } from "./arrange";
import { earnerOf } from "./earner";
import { LiveTile, type TileState } from "./tile";

/** More than this and neither the pictures nor most computers are worth it. */
export const MAX_TILES = 6;

export type MultiState = {
  list: ChannelRef[];
  /** The stream with the chat and, unless others are unmuted next to it, the sound. */
  main: string | null;
  /** The stream whose chat is open below the main one, or null. */
  split: string | null;
  /** The stream chosen to earn Kick XP; null follows the main one. */
  xp: string | null;
  layout: Layout;
  tiles: Record<string, TileState>;
  /** The page is on screen and its streams are running. */
  open: boolean;
  full: boolean;
};

const isLayout = (v: unknown): v is Layout => v === "grid" || v === "focus";

const isSlug = (v: unknown): v is string | null => v === null || typeof v === "string";

export const multi = createStore<MultiState>({
  list: load("multi", [] as ChannelRef[], arrayOf(isChannelRef)).slice(0, MAX_TILES),
  main: null,
  split: load("multiSplit", null, isSlug),
  xp: load("multiXp", null, isSlug),
  layout: load<Layout>("multiLayout", "grid", isLayout),
  tiles: {},
  open: false,
  full: false,
});
export const useMulti = <T>(select: (s: MultiState) => T): T => useStore(multi, select);

const engines = new Map<string, LiveTile>();
export const engineOf = (slug: string) => engines.get(slug);

/** Delay of a stream, so its chat shows each message when the picture gets there. */
export function multiLatency(channelId: number): number | null {
  const { tiles } = multi.get();
  const slug = Object.keys(tiles).find((s) => tiles[s].channel?.id === channelId);
  return slug ? (engines.get(slug)?.latency ?? null) : null;
}

function setList(list: ChannelRef[]) {
  multi.set({ list });
  save("multi", list);
}

function start({ slug }: ChannelRef) {
  if (engines.has(slug)) return;
  const { volume, muted } = prefs.get();
  const engine = new LiveTile(slug, { muted: multi.get().main !== slug || muted, volume: volume || 0.5 }, (state) =>
    multi.set((s) => ({ tiles: { ...s.tiles, [slug]: state } })),
  );
  engines.set(slug, engine);
  multi.set((s) => ({ tiles: { ...s.tiles, [slug]: engine.state } }));
}

function end(slug: string) {
  engines.get(slug)?.destroy();
  engines.delete(slug);
  multi.set((s) => {
    const tiles = { ...s.tiles };
    delete tiles[slug];
    return { tiles };
  });
}

/** Gives a stream the chat and, alone, the sound. */
export function setMain(slug: string) {
  const { main, split } = multi.get();
  if (main === slug) return;
  // The second chat becoming the first one trades places with it.
  if (split === slug) setSplit(main);
  multi.set({ main: slug });
  for (const [s, engine] of engines) engine.sound({ muted: s !== slug });
}

/** Opens the chat of another stream below the main one, or closes it. */
export function setSplit(split: string | null) {
  multi.set({ split });
  save("multiSplit", split);
}

/** Chooses the stream that earns XP. Switching sound or chat later does not change it. */
export function setXp(xp: string | null) {
  multi.set({ xp });
  save("multiXp", xp);
}

export function setLayout(layout: Layout) {
  multi.set({ layout });
  save("multiLayout", layout);
}

/** Adds a stream. Says so only when the page is not open to show it. */
export function addToMulti(ref: ChannelRef) {
  const { list, open } = multi.get();
  if (list.some((c) => c.slug === ref.slug)) return;
  const show = open ? undefined : { label: t("Open", "Aç"), run: () => navigate({ name: "multi" }) };
  if (list.length >= MAX_TILES) {
    toast(t(`Multi-view holds up to ${MAX_TILES} streams. Remove one first.`, `Çoklu izlemede en çok ${MAX_TILES} yayın olur. Önce birini çıkar.`), show);
    return;
  }
  const added = { slug: ref.slug, name: ref.name, avatar: ref.avatar };
  setList([...list, added]);
  if (!open) {
    toast(t(`${ref.name} added to multi-view`, `${ref.name} çoklu izlemeye eklendi`), show);
    return;
  }
  if (!multi.get().main) multi.set({ main: ref.slug });
  start(added);
}

export function removeFromMulti(slug: string) {
  const { list, main, xp } = multi.get();
  const at = list.findIndex((c) => c.slug === slug);
  if (at < 0) return;
  const rest = list.filter((c) => c.slug !== slug);
  setList(rest);
  end(slug);
  if (xp === slug) setXp(null);
  if (multi.get().split === slug) setSplit(null);
  if (main === slug) {
    multi.set({ main: null });
    if (rest.length) setMain(rest[Math.min(at, rest.length - 1)].slug);
  }
  if (!rest.length) void setMultiFull(false);
}

function refOf(slug: string): ChannelRef {
  const c = peekQuery<Channel>(`channel:${slug}`);
  return { slug, name: c?.name ?? slug, avatar: c?.avatar ?? null };
}

/**
 * Opens the page. Given channels (the open tabs) become its streams; otherwise an empty page
 * starts with what plays now. What plays now keeps the sound.
 */
export function openMulti(slugs?: string[]) {
  const source = player.get().source;
  const playing = source?.kind === "live" ? source.channel.slug : null;
  const want = [...new Set(slugs ?? (playing && !multi.get().list.length ? [playing] : []))];
  if (want.length) setList(want.slice(0, MAX_TILES).map(refOf));
  if (want.length > MAX_TILES) toast(t(`Only the first ${MAX_TILES} tabs fit.`, `Yalnızca ilk ${MAX_TILES} sekme sığdı.`));
  if (playing) multi.set({ main: playing });
  navigate({ name: "multi" });
}

let quiet = false;
/** The next time the page goes away, its stream ends instead of moving to the corner. */
export function endMultiQuietly() {
  quiet = true;
}

/** Runs the streams while the page is on screen. Leaving it, the one that earns XP goes on in the corner, else the main one. */
export function enterMulti(): () => void {
  const { list, main: kept } = multi.get();
  if (player.get().source) stop();
  quiet = false;
  const main = list.some((c) => c.slug === kept) ? kept : (list[0]?.slug ?? null);
  multi.set({ open: true, main });
  const { split } = multi.get();
  if (split && (split === main || !list.some((c) => c.slug === split))) setSplit(null);
  list.forEach(start);
  return () => {
    const s = multi.get();
    const { tiles } = s;
    const slug = (s.xp && auth.get().me && earnerOf(s)) || s.main;
    const tile = slug ? tiles[slug] : undefined;
    multi.set({ open: false });
    for (const open of [...engines.keys()]) end(open);
    void setMultiFull(false);
    const channel = !quiet && (tile?.phase === "playing" || tile?.phase === "waiting") ? tile.channel : null;
    if (!channel) return;
    // After the next page had its say: a channel page starts its own stream.
    queueMicrotask(() => {
      if (multi.get().open || player.get().source) return;
      playLive(channel);
      player.set({ theater: false });
    });
  };
}

export async function setMultiFull(full: boolean) {
  if (multi.get().full === full) return;
  multi.set({ full });
  await getCurrentWindow().setFullscreen(full).catch(() => {});
}

/** Mutes or unmutes the main stream (M). */
export function toggleMainSound() {
  const { main, tiles } = multi.get();
  if (main && tiles[main]) engines.get(main)?.sound({ muted: !tiles[main].muted });
}
