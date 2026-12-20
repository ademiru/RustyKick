import { api } from "../api/commands";
import { on } from "../api/events";
import { createStore, useStore } from "../lib/store";
import { auth } from "./auth";
import { earnerOf } from "../multi/earner";
import { multi } from "../multi/state";
import { player } from "./player";

/** Whether Kick is being told about the stream playing now, so it credits watch time (level XP). */
export const presence = createStore({ active: false, from: null as string | null });
export const usePresence = () => useStore(presence, (s) => s.active);
/** Name of the channel the watch time goes to, or null. */
export const useEarningFrom = () => useStore(presence, (s) => (s.active ? s.from : null));

/**
 * Reports watch time exactly while the player plays a live stream for the signed-in viewer:
 * playing or catching up after a stall counts, a pause or anything else stops it.
 * In the multi view that is the stream chosen for it (`earnerOf`), one at a time as on kick.com.
 */
export function initPresence() {
  let key = "";
  const sync = () => {
    const { source, intent } = player.get();
    const m = multi.get();
    const slug = m.open ? earnerOf(m) : null;
    const channel = slug ? m.tiles[slug]?.channel : null;
    const now = m.open
      ? channel?.live ? { channel: channel.id, live: channel.live.id, name: channel.name } : null
      : source?.kind === "live" && intent ? { channel: source.channel.id, live: source.live.id, name: source.channel.name } : null;
    const live = auth.get().me ? now : null;
    const next = live ? `${live.channel}:${live.live}` : "";
    if (next === key) return;
    key = next;
    presence.set({ from: live?.name ?? null });
    void api.watchPresence(live?.channel ?? null, live?.live ?? null).catch(() => {});
  };
  const offs = [player.subscribe(sync), multi.subscribe(sync), auth.subscribe(sync), on("presence", (active) => presence.set({ active }))];
  sync();
  return () => {
    offs.forEach((off) => off());
    void api.watchPresence(null, null).catch(() => {});
  };
}
