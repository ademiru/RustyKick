import { api } from "../api/commands";
import { on } from "../api/events";
import { createStore, useStore } from "../lib/store";
import { earnerOf } from "../multi/earner";
import { engineOf, multi } from "../multi/state";
import { auth } from "./auth";
import { player, video } from "./player";
import { playbackMs } from "./xpMath";

// active only describes the viewer socket, never credit on the account.
const idle = { active: false, playing: false, key: "", from: null as string | null, live: 0, channel: 0 };
export const presence = createStore(idle);
export const usePresence = () => useStore(presence, (s) => s.active);
export const useWatch = () => useStore(presence, (s) => s);
const clock = createStore({ ms: 0 });
export const usePlayedMs = () => useStore(clock, (s) => s.ms);

/** Only report the selected live stream, and only once its media clock actually advances. */
export function initPresence() {
  let media: HTMLVideoElement | undefined;
  let timer: number | undefined;
  let at = 0;
  let position = 0;
  const report = (playing: boolean) => {
    const current = presence.get();
    if (playing === current.playing) return;
    presence.set({ playing, active: false });
    void api.watchPresence(playing ? current.channel : null, playing ? current.live : null).catch(() => {});
  };
  const sample = () => {
    if (!media) return;
    const now = performance.now();
    const elapsed = playbackMs(now - at, media.currentTime - position, media);
    position = media.currentTime;
    at = now;
    report(elapsed > 0);
    if (elapsed) clock.set((s) => ({ ms: s.ms + elapsed }));
  };
  const stop = () => {
    window.clearInterval(timer);
    media = undefined;
    report(false);
  };
  const sync = () => {
    const { source, phase, intent } = player.get();
    const m = multi.get();
    const slug = m.open ? earnerOf(m) : null;
    const tile = slug ? m.tiles[slug] : null;
    const single = !m.open && source?.kind === "live" ? source : null;
    const channel = single?.channel ?? tile?.channel;
    const live = single?.live ?? tile?.channel?.live;
    const me = auth.get().me;
    const key = me && channel && live ? `${me.id}:${channel.id}:${live.id}` : "";
    const next = !key ? undefined : single ? (intent && phase === "playing" ? video : undefined)
      : slug && tile?.phase === "playing" ? engineOf(slug)?.video : undefined;
    const changed = presence.get().key !== key;
    if (!changed && next === media) return;
    stop();
    if (changed) {
      clock.set({ ms: 0 });
      presence.set(key && channel && live ? { key, channel: channel.id, live: live.id, from: channel.name } : idle);
    }
    if (!next) return;
    media = next;
    position = next.currentTime;
    at = performance.now();
    timer = window.setInterval(sample, 1000);
  };
  const offs = [player.subscribe(sync), multi.subscribe(sync), auth.subscribe(sync), on("presence", (active) => {
    presence.set({ active: active && presence.get().playing });
  })];
  sync();
  return () => {
    offs.forEach((off) => off());
    stop();
    presence.set(idle);
    clock.set({ ms: 0 });
  };
}
