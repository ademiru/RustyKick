import { api } from "../api/commands";
import { on } from "../api/events";
import { createStore, useStore } from "../lib/store";
import { earnerOf } from "../multi/earner";
import { engineOf, multi } from "../multi/state";
import { auth } from "./auth";
import { player, video } from "./player";
import { recordWatched, saveWatched } from "./watchTime";
import { playbackMs } from "./xpMath";

/** Kick is told about every two played minutes. */
export const REPORT_MS = 120_000;
/** A stream that stalls for less than this is still being watched. */
const STALL_MS = 15_000;

// active only describes the viewer socket, never credit on the account.
const idle = {
  active: false, playing: false, key: "", from: null as string | null, live: 0, channel: 0,
  /** Watch reports sent for this stream, and the played time at the last one. */
  reports: 0, reportedAt: 0,
  /** When a refused or dropped connection is tried again (ms). */
  retryAt: null as number | null,
};
export const presence = createStore(idle);
export const usePresence = () => useStore(presence, (s) => s.active);
export const useWatch = () => useStore(presence, (s) => s);
const clock = createStore({ ms: 0 });
export const usePlayedMs = () => useStore(clock, (s) => s.ms);

/** Asks for a new connection for the stream that is playing. */
export function renewPresence() {
  const { playing, channel, live } = presence.get();
  if (playing) void api.watchPresence(channel, live, true).catch(() => {});
}

/** Only report the selected live stream, and only once its media clock actually advances. */
export function initPresence() {
  let media: HTMLVideoElement | undefined;
  let timer: number | undefined;
  let at = 0;
  let position = 0;
  let credit: (ms: number) => void = () => {};
  let moved = 0;
  let sent = 0;
  const report = (playing: boolean) => {
    const current = presence.get();
    if (playing === current.playing) return;
    presence.set({ playing, active: false, retryAt: null });
    void api.watchPresence(playing ? current.channel : null, playing ? current.live : null).catch(() => {});
  };
  // A jump is not playback, however slowly the samples come.
  const jumped = () => {
    if (media) position = media.currentTime;
  };
  // A background window's timers may run once a minute, so each sample covers whatever time went by.
  const sample = () => {
    if (!media) return;
    const now = performance.now();
    const elapsed = playbackMs(now - at, media.currentTime - position, media);
    position = media.currentTime;
    at = now;
    if (elapsed) moved = now;
    if (elapsed || now - moved > STALL_MS) report(elapsed > 0);
    if (elapsed) {
      clock.set((s) => ({ ms: s.ms + elapsed }));
      credit(elapsed);
    }
  };
  const stop = () => {
    window.clearInterval(timer);
    media?.removeEventListener("seeking", jumped);
    media?.removeEventListener("seeked", jumped);
    media = undefined;
    report(false);
    saveWatched();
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
    const next = !key ? undefined : single ? (intent && (phase === "playing" || phase === "waiting") ? video : undefined)
      : slug && tile ? engineOf(slug)?.video : undefined;
    const changed = presence.get().key !== key;
    if (!changed && next === media) return;
    stop();
    if (changed) {
      clock.set({ ms: 0 });
      presence.set(key && channel && live ? { ...idle, key, channel: channel.id, live: live.id, from: channel.name } : idle);
    }
    if (!next || !me || !channel) return;
    credit = (ms) => recordWatched(me.id, channel, ms);
    media = next;
    position = next.currentTime;
    at = moved = performance.now();
    next.addEventListener("seeking", jumped);
    next.addEventListener("seeked", jumped);
    timer = window.setInterval(sample, 1000);
  };
  const offs = [player.subscribe(sync), multi.subscribe(sync), auth.subscribe(sync), on("presence", ({ active, reports, retryMs }) => {
    const now = presence.get();
    // A new stream's socket opens after the old one's last word: only a sent report counts for this one.
    const more = now.playing && active && reports !== sent;
    sent = reports;
    presence.set({
      active: active && now.playing,
      retryAt: retryMs == null ? null : Date.now() + retryMs,
      ...(more && { reports: now.reports + 1, reportedAt: clock.get().ms }),
    });
  })];
  sync();
  return () => {
    offs.forEach((off) => off());
    stop();
    presence.set(idle);
    clock.set({ ms: 0 });
  };
}
