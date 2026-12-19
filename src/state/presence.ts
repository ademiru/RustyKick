import { api } from "../api/commands";
import { on } from "../api/events";
import { createStore, useStore } from "../lib/store";
import { auth } from "./auth";
import { player } from "./player";

/** Whether Kick is being told about the stream playing now, so it credits watch time (level XP). */
export const presence = createStore({ active: false });
export const usePresence = () => useStore(presence, (s) => s.active);

/**
 * Reports watch time exactly while the player plays a live stream for the signed-in viewer:
 * playing or catching up after a stall counts, a pause or anything else stops it.
 */
export function initPresence() {
  let key = "";
  const sync = () => {
    const { source, intent } = player.get();
    const live = auth.get().me && source?.kind === "live" && intent ? source : null;
    const next = live ? `${live.channel.id}:${live.live.id}` : "";
    if (next === key) return;
    key = next;
    void api.watchPresence(live?.channel.id ?? null, live?.live.id ?? null).catch(() => {});
  };
  const offs = [player.subscribe(sync), auth.subscribe(sync), on("presence", (active) => presence.set({ active }))];
  sync();
  return () => {
    offs.forEach((off) => off());
    void api.watchPresence(null, null).catch(() => {});
  };
}
