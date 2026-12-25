import Hls, { ErrorTypes, Events, type ErrorData } from "hls.js";
import { getCurrentWindow } from "@tauri-apps/api/window";
import { api, toApiError } from "../api/commands";
import { on } from "../api/events";
import type { Channel, Clip, Live, Vod } from "../api/types";
import { t } from "../lib/i18n";
import { fetchQuery, updateQueryData } from "../lib/query";
import { createStore, useStore } from "../lib/store";
import { createIpcLoader } from "../player/ipcLoader";
import { LiveSync } from "../player/liveSync";
import { watchRecording } from "../player/recording";
import { addRecent, library, setProgress } from "./library";
import { noteChannel } from "./live";
import { prefs } from "./prefs";
import { ERROR_COPY, toast } from "./toasts";

export type PlayChannel = {
  id: number;
  slug: string;
  name: string;
  avatar: string | null;
  verified: boolean;
  chatroomId: number;
};

export type Source =
  | { kind: "live"; channel: PlayChannel; live: Live }
  | { kind: "vod"; channel: PlayChannel; vod: Vod }
  | { kind: "clip"; channel: PlayChannel; clip: Clip };

export const sourceTitle = (s: Source) =>
  s.kind === "live" ? s.live.title : s.kind === "vod" ? s.vod.title : s.clip.title;
export const sourceThumb = (s: Source) =>
  s.kind === "live" ? s.live.thumbnail : s.kind === "vod" ? s.vod.thumbnail : s.clip.thumbnail;

export type Quality = { index: number; height: number; fps: number; label: string };

export type Phase = "idle" | "loading" | "playing" | "paused" | "waiting" | "ended" | "error";

/** "cinema" fills the window: theater mode and fullscreen are the same view. */
export type SlotName = "cinema" | "stage" | "mini";
const SLOT_ORDER: SlotName[] = ["cinema", "stage", "mini"];

export type PlayerState = {
  source: Source | null;
  /** Playable archive of this ended live source, never the channel's previous VOD. */
  recording: Vod | null;
  phase: Phase;
  /** What the user asked for. Controls show this, so they never flicker while media loads or stalls. */
  intent: boolean;
  /** User-facing error copy when phase is "error". */
  error: string | null;
  /** Seconds; 0 until known. VOD and clip only. */
  duration: number;
  levels: Quality[];
  /** Selected level index, -1 = automatic. */
  level: number;
  /** Level index hls.js is currently playing. */
  activeLevel: number;
  behindLive: boolean;
  /** Playback speed; VOD and clip only. */
  speed: number;
  slot: SlotName | null;
  theater: boolean;
  fullscreen: boolean;
  /** Playing in the small window that stays above other programs. */
  pip: boolean;
};

export const player = createStore<PlayerState>({
  source: null,
  recording: null,
  phase: "idle",
  intent: false,
  error: null,
  duration: 0,
  levels: [],
  level: -1,
  activeLevel: -1,
  behindLive: false,
  speed: 1,
  slot: null,
  theater: false,
  fullscreen: false,
  pip: false,
});

/** Media position in seconds. Live: `start`..`edge` is the seekable window; VOD/clip: 0..duration. */
export type ClockState = { t: number; buffered: number; start: number; edge: number };

/** ~4 Hz clock for time labels; seekbars read the element directly per frame. */
export const clock = createStore<ClockState>({ t: 0, buffered: 0, start: 0, edge: 0 });

export const video = document.createElement("video");
video.className = "kv-video";
video.playsInline = true;
video.preload = "auto";
video.disableRemotePlayback = true;
// Keeps the browser's own button off the picture; `togglePip` lifts it for as long as it is needed.
video.disablePictureInPicture = true;

let hls: Hls | null = null;
export const recordingUrl = () => player.get().source?.kind === "live" ? null : hls?.url;
let loadSeq = 0;
let sync: LiveSync | null = null;
/** Consecutive reconnects of the current source; forgotten once playback has been healthy for a while. */
let attempts = 0;
let retryTimer = 0;
let healthySince = 0;
let lastProgressSave = 0;

let disposeLive: (() => void) | undefined;

const toPlayChannel = (c: PlayChannel): PlayChannel => ({
  id: c.id,
  slug: c.slug,
  name: c.name,
  avatar: c.avatar,
  verified: c.verified,
  chatroomId: c.chatroomId,
});

// ---------------------------------------------------------------- slots

const slots = new Map<SlotName, HTMLElement>();

type MovableHost = HTMLElement & { moveBefore(node: Node, before: Node | null): void };

/** Where the element plays on unseen: out of the page it would stop. */
const parking = document.createElement("div");
parking.className = "video-parking";
document.body.append(parking);

function placeVideo() {
  if (prefs.get().podcast) {
    if (video.parentElement !== parking) parking.append(video);
    player.set({ slot: slots.has("cinema") ? "cinema" : null });
    return;
  }
  const name = SLOT_ORDER.find((n) => slots.has(n)) ?? null;
  const host = name ? slots.get(name)! : null;
  // appendChild moves the element in one step, so playback never pauses or restarts.
  // The separate window closes when its video leaves the page even for that step, and moveBefore never does.
  if (host && video.parentElement !== host) {
    if (player.get().pip && video.isConnected && "moveBefore" in host) (host as MovableHost).moveBefore(video, null);
    else host.appendChild(video);
  }
  player.set({ slot: name });
}

export function registerSlot(name: SlotName, el: HTMLElement): () => void {
  slots.set(name, el);
  placeVideo();
  return () => {
    if (slots.get(name) === el) slots.delete(name);
    placeVideo();
  };
}

// ---------------------------------------------------------------- volume

function applyVolume() {
  const { volume, muted } = prefs.get();
  video.volume = volume;
  video.muted = muted || volume === 0;
}
applyVolume();
prefs.subscribe(applyVolume);

export function setVolume(v: number) {
  const volume = Math.min(1, Math.max(0, v));
  prefs.set({ volume, muted: volume === 0 ? prefs.get().muted : false });
}

export function toggleMute() {
  const { muted, volume } = prefs.get();
  if (muted || volume === 0) prefs.set({ muted: false, volume: volume === 0 ? 0.5 : volume });
  else prefs.set({ muted: true });
}

// ---------------------------------------------------------------- picture

export type Picture = { brightness: number; contrast: number; saturation: number; flipX: boolean; flipY: boolean };
export const PICTURE_DEFAULTS: Picture = { brightness: 1, contrast: 1, saturation: 1, flipX: false, flipY: false };
/** Picture adjustments last until the app closes: a forgotten filter should not greet the next day. */
export const picture = createStore<Picture>(PICTURE_DEFAULTS);
picture.subscribe(() => {
  const p = picture.get();
  const plain = p.brightness === 1 && p.contrast === 1 && p.saturation === 1;
  video.style.filter = plain ? "" : `brightness(${p.brightness}) contrast(${p.contrast}) saturate(${p.saturation})`;
  video.style.transform = p.flipX || p.flipY ? `scale(${p.flipX ? -1 : 1}, ${p.flipY ? -1 : 1})` : "";
});

// ---------------------------------------------------------------- loading

/** Lets go of the current stream but keeps the last frame on screen. */
function detach() {
  window.clearTimeout(retryTimer);
  sync?.destroy();
  sync = null;
  hls?.destroy();
  hls = null;
}

function teardown() {
  saveProgress();
  disposeLive?.();
  disposeLive = undefined;
  detach();
  video.removeAttribute("src");
  video.load();
  attempts = 0;
  clock.set({ t: 0, buffered: 0, start: 0, edge: 0 });
}

function fail(message: string) {
  detach();
  player.set({ phase: "error", error: message, intent: false });
}

function saveProgress() {
  const { source, duration, phase } = player.get();
  if (source?.kind === "vod" && phase !== "ended" && video.currentTime > 0) {
    lastProgressSave = Date.now();
    setProgress(source.vod.id, video.currentTime, duration);
  }
}

function qualityLabel(height: number, fps: number) {
  return `${height}p${fps > 31 ? Math.round(fps) : ""}`;
}

function startPlayback(seq: number) {
  if (seq !== loadSeq || !player.get().intent) return;
  video.play().catch((e: unknown) => {
    if (seq !== loadSeq || !player.get().intent) return;
    if (e instanceof DOMException && e.name === "AbortError") return;
    // Autoplay restrictions are not a user mute preference. Retry on a gesture.
    player.set({ phase: "paused", intent: false });
    if (e instanceof DOMException && e.name === "NotAllowedError") {
      toast(t("Click the video to play.", "Oynatmak için videoya tıkla."));
    }
  });
}

/** The quality asked for, among those this stream has; -1 = automatic. */
function wantedLevel(levels: Quality[]): number {
  const want = prefs.get().quality;
  return want ? (levels.find((l) => l.height <= want) ?? levels[levels.length - 1])?.index ?? -1 : -1;
}

/** Kick has no stream with sound alone; the smallest one carries the same sound with a tiny picture. */
const smallest = (h: Hls) => h.levels.reduce((low, l, i) => (l.bitrate < h.levels[low].bitrate ? i : low), 0);

/** Sound without the picture, or back. The sound goes on: only what is loaded next changes. */
export function setPodcast(on: boolean) {
  if (prefs.get().podcast === on) return;
  if (on && player.get().pip) void togglePip();
  prefs.set({ podcast: on });
  placeVideo();
  if (on) {
    if (player.get().fullscreen) void setFullscreen(false);
    setTheater(false);
  }
  if (!hls?.levels.length) return;
  const { level } = player.get();
  if (sync) sync.setLevel(on ? smallest(hls) : level);
  else if (on) hls.loadLevel = smallest(hls);
  else {
    hls.bandwidthEstimate = prefs.get().bandwidth;
    // What is held ahead is minutes of the tiny picture; start over from here with the real one.
    hls.currentLevel = level;
  }
}

function attachHls(url: string, seq: number, opts: { live: boolean; startAt?: number }) {
  const h = new Hls({
    enableWorker: true,
    lowLatencyMode: false, // LiveSync holds the distance to live; hls.js would fight it
    // Long enough to go back to what chat has just reacted to.
    backBufferLength: 90,
    maxBufferLength: opts.live ? 60 : 30,
    startPosition: opts.startAt ?? -1,
    abrEwmaDefaultEstimate: prefs.get().bandwidth,
    ...(opts.live
      ? {
          // Live playlists only allow kick.com origins (CORS), so they stream through the backend.
          loader: createIpcLoader({
            onPlaylist: (p) => sync?.onPlaylist(p),
            onFragment: (f) => sync?.onFragment(f),
          }),
        }
      : {}),
  });
  // Segments are appended while they download. hls.js only refuses this option for unknown loaders
  // at construction; ours reports progress the way its own fetch loader does.
  if (opts.live) h.config.progressive = true;
  hls = h;
  sync = opts.live
    ? new LiveSync(h, video, {
        mode: () => prefs.get().latency,
        bandwidth: prefs.get().bandwidth,
        onBandwidth: (bps) => prefs.set({ bandwidth: Math.round(bps) }),
        onDead: () => reconnect(seq, opts.live),
      })
    : null;
  h.on(Events.MANIFEST_PARSED, () => {
    if (seq !== loadSeq) return;
    const levels = h.levels
      .map((l, index) => ({
        index,
        height: l.height,
        fps: l.frameRate || 0,
        label: qualityLabel(l.height, l.frameRate || 0),
      }))
      .filter((l) => l.height > 0)
      .sort((a, b) => b.height - a.height || b.fps - a.fps);
    const level = wantedLevel(levels);
    const load = prefs.get().podcast ? smallest(h) : level;
    if (sync) sync.setLevel(load);
    else if (load >= 0) {
      h.startLevel = load;
      h.loadLevel = load;
    }
    player.set({ levels, level });
    startPlayback(seq);
  });
  h.on(Events.LEVEL_SWITCHED, (_e, d) => {
    if (seq === loadSeq) player.set({ activeLevel: d.level });
  });
  if (!opts.live) {
    h.on(Events.FRAG_BUFFERED, () => {
      const bps = h.bandwidthEstimate;
      // The tiny pieces of podcast mode say nothing about how fast the connection is.
      if (!prefs.get().podcast && Number.isFinite(bps) && bps > 0) prefs.set({ bandwidth: Math.round(bps) });
    });
  }
  h.on(Events.ERROR, (_e, d) => {
    if (seq === loadSeq && d.fatal) recover(d, seq, opts.live);
  });
  h.loadSource(url);
  h.attachMedia(video);
}

function recover(d: ErrorData, seq: number, live: boolean) {
  if (!hls) return;
  if (d.type === ErrorTypes.MEDIA_ERROR && attempts === 0) {
    attempts++;
    hls.recoverMediaError();
    startPlayback(seq);
    return;
  }
  reconnect(seq, live);
}

const RETRY_MS = [300, 1000, 2000, 4000, 8000, 15_000, 15_000, 15_000];

/**
 * Starts the current source again with a fresh address, waiting longer each time. Signed live
 * addresses expire and streamers' connections drop, so a dead stream is asked for again before
 * the user hears about it.
 */
function reconnect(seq: number, live: boolean) {
  if (seq !== loadSeq) return;
  const { source, intent } = player.get();
  if (!source) return;
  if (attempts >= RETRY_MS.length) {
    fail(live ? t("Can’t connect to the stream", "Yayına ulaşılamıyor") : t("Can’t play this video", "Video oynatılamıyor"));
    return;
  }
  const wait = RETRY_MS[attempts++];
  const at = live ? undefined : video.currentTime;
  loadSeq++;
  const next = loadSeq;
  detach();
  if (intent) player.set({ phase: "waiting" });
  retryTimer = window.setTimeout(() => {
    void load(source, next, at).catch((e: unknown) => {
      if (next !== loadSeq) return;
      const err = toApiError(e);
      if (err.kind === "network" || err.kind === "internal" || err.kind === "rateLimited") reconnect(next, live);
      else fail(ERROR_COPY[err.kind].title);
    });
  }, wait);
}

/** Asks Kick for the source's current address and plays it. */
async function load(source: Source, seq: number, startAt?: number) {
  if (source.kind === "live") {
    const ch = await fetchQuery(`channel:${source.channel.slug}`, () => api.channelGet(source.channel.slug));
    if (seq !== loadSeq) return;
    noteChannel(ch);
    if (!ch.live?.playbackUrl) {
      endLive();
      return;
    }
    player.set({ source: { ...source, live: ch.live } });
    attachHls(ch.live.playbackUrl, seq, { live: true });
  } else {
    const url =
      source.kind === "vod"
        ? (await api.vodSource(source.channel.id, source.vod.id)).playbackUrl
        : (await api.clipSource(source.clip.id)).videoUrl;
    if (seq === loadSeq) attachHls(url, seq, { live: false, startAt });
  }
}

window.addEventListener("pagehide", saveProgress);
/** Takes up a stream that gave up or is stuck waiting; one that plays is left alone. */
export function revivePlayer() {
  const { source, phase } = player.get();
  if (!source || (phase !== "waiting" && phase !== "error")) return;
  attempts = 0;
  player.set({ intent: true, error: null, phase: "waiting" });
  reconnect(loadSeq, source.kind === "live");
}
window.addEventListener("online", revivePlayer);

function begin(source: Source, poster: string | null): number {
  loadSeq++;
  teardown();
  video.poster = poster ?? "";
  player.set({
    source,
    recording: null,
    phase: "loading",
    intent: true,
    speed: 1,
    error: null,
    duration: source.kind === "vod" ? source.vod.durationMs / 1000 : source.kind === "clip" ? source.clip.durationS : 0,
    levels: [],
    level: -1,
    activeLevel: -1,
    behindLive: false,
  });
  updateMediaSession(source);
  return loadSeq;
}

export function playLive(channel: Channel) {
  const live = channel.live;
  if (!live) return;
  const pc = toPlayChannel(channel);
  const seq = begin({ kind: "live", channel: pc, live }, live.thumbnail);
  // The player outlives the channel page (mini-player and cinema).
  disposeLive = on("channel:live", (event) => {
    if (event.channelId === pc.id && !event.live) endLive();
  });
  addRecent({ type: "channel", at: Date.now(), slug: pc.slug, name: pc.name, avatar: pc.avatar });
  if (!live.playbackUrl) {
    fail(t("Couldn’t get the stream URL", "Yayın adresi alınamadı"));
    return;
  }
  attachHls(live.playbackUrl, seq, { live: true });
  if (prefs.get().autoTheater && !prefs.get().podcast) player.set({ theater: true });
}

/** `from`: seconds, ahead of where you left off. */
export async function playVod(channel: PlayChannel, vod: Vod, from?: number) {
  const pc = toPlayChannel(channel);
  const seq = begin({ kind: "vod", channel: pc, vod }, vod.thumbnail);
  addRecent({
    type: "vod",
    at: Date.now(),
    id: vod.id,
    title: vod.title,
    thumbnail: vod.thumbnail,
    durationMs: vod.durationMs,
    startedAt: vod.startedAt,
    channel: { slug: pc.slug, name: pc.name, avatar: pc.avatar },
  });
  try {
    const src = await api.vodSource(channel.id, vod.id);
    if (seq !== loadSeq) return;
    const saved = library.get().progress[vod.id];
    const dur = src.durationMs / 1000;
    // A broadcast that is still on has no length yet.
    const startAt = from !== undefined && (!dur || from < dur) ? Math.max(0, from) : saved && saved.t > 10 && saved.t < dur - 30 ? saved.t : undefined;
    player.set({ duration: dur || player.get().duration });
    attachHls(src.playbackUrl, seq, { live: false, startAt });
  } catch (e) {
    if (seq === loadSeq) fail(ERROR_COPY[toApiError(e).kind].title);
  }
}

/** The recording of a broadcast that is still on, and how long it was when it last ran out. */
let running: { id: string; end: number } | null = null;

/** Plays a live broadcast from its beginning, or from the moment `at`; opening a channel always starts at the live moment. */
export async function playFromStart(channel: Channel, at?: number) {
  const before = player.get().source;
  try {
    const vod = await api.liveRecording(channel.id);
    if (player.get().source !== before) return;
    running = { id: vod.id, end: 0 };
    await playVod(channel, vod, at === undefined ? undefined : (at - Date.parse(vod.startedAt)) / 1000);
  } catch (e) {
    if (player.get().source !== before) return;
    toast(toApiError(e).kind === "notFound"
      ? t("This broadcast has no recording to watch from the start.", "Bu yayının baştan izlenebilecek bir kaydı yok.")
      : t("Couldn’t open the broadcast from the start", "Yayın baştan açılamadı"));
  }
}

/** The recording so far ran out: continue with what was added since, or with the live stream. */
function continueRunning(source: Extract<Source, { kind: "vod" }>, end: number) {
  const seq = loadSeq;
  // The recording trails the stream a little. That close to it, there is nothing new to load yet.
  const missed = Date.now() - Date.parse(source.vod.startedAt) - end * 1000;
  const more = missed > 90_000 && !!running && end - running.end > 20;
  running = running && { ...running, end };
  player.set({ phase: "waiting" });
  void withChannel(source.channel.slug, (ch) => {
    if (seq !== loadSeq) return;
    if (ch.live && !more) playLive(ch);
    else if (ch.live) {
      detach();
      loadSeq++;
      const next = loadSeq;
      return load(source, next, end).catch(() => reconnect(next, false));
    } else {
      running = null;
      player.set({ phase: "ended", intent: false });
    }
  });
}

export async function playClip(channel: Channel, clip: Clip) {
  // A clip is opened to be seen.
  setPodcast(false);
  const pc = toPlayChannel(channel);
  const seq = begin({ kind: "clip", channel: pc, clip }, clip.thumbnail);
  addRecent({
    type: "clip",
    at: Date.now(),
    id: clip.id,
    title: clip.title,
    thumbnail: clip.thumbnail,
    durationS: clip.durationS,
    channel: { slug: pc.slug, name: pc.name, avatar: pc.avatar },
  });
  try {
    const src = await api.clipSource(clip.id);
    if (seq !== loadSeq) return;
    attachHls(src.videoUrl, seq, { live: false });
  } catch (e) {
    if (seq === loadSeq) fail(ERROR_COPY[toApiError(e).kind].title);
  }
}

/** Fetches (or reuses) the channel, then plays. For lists that only know the slug. */
export async function withChannel(slug: string, run: (c: Channel) => void | Promise<void>) {
  try {
    const ch = await fetchQuery(`channel:${slug}`, () => api.channelGet(slug));
    noteChannel(ch);
    await run(ch);
  } catch (e) {
    toast(ERROR_COPY[toApiError(e).kind].title);
  }
}

export function stop() {
  loadSeq++;
  teardown();
  video.poster = "";
  player.set({
    source: null,
    recording: null,
    phase: "idle",
    intent: false,
    speed: 1,
    error: null,
    duration: 0,
    levels: [],
    level: -1,
    activeLevel: -1,
    behindLive: false,
    theater: false,
  });
  if ("mediaSession" in navigator) navigator.mediaSession.metadata = null;
  if (player.get().fullscreen) void setFullscreen(false);
}

/** The watched channel's broadcast ended. */
function endLive() {
  const { source, phase } = player.get();
  if (source?.kind !== "live" || phase === "ended") return;
  loadSeq++;
  detach();
  video.pause();
  disposeLive?.();
  const { channel, live } = source;
  disposeLive = watchRecording(channel, live.startedAt, api, (recording, videos) => {
    player.set({ recording });
    updateQueryData<Vod[]>(`videos:${channel.slug}`, () => videos);
  });
  player.set({ phase: "ended", intent: false, error: null, behindLive: false, levels: [] });
  updateQueryData<Channel>(`channel:${channel.slug}`, (c) => c.live?.id === live.id ? { ...c, live: null } : c);
}

// ---------------------------------------------------------------- controls

export function togglePlay() {
  const { source, phase, intent } = player.get();
  if (!source) return;
  if (phase === "ended" || phase === "error") replay();
  else if (intent) pause();
  else resume();
}

export function pause() {
  if (!player.get().source || player.get().phase === "ended") return;
  player.set({ intent: false, phase: "paused" });
  video.pause();
  saveProgress();
}

function resume() {
  player.set({ intent: true, phase: video.readyState >= 3 ? "playing" : "waiting" });
  // A live stream goes on without us: continue with what is happening now.
  if (player.get().source?.kind === "live" && sync?.follow) sync.jump();
  startPlayback(loadSeq);
}

/** Ended VOD/clip: play again from the start. Errors and ended streams: load the source again. */
function replay() {
  const { source, phase } = player.get();
  if (!source) return;
  if (source.kind !== "live" && phase === "ended") {
    video.currentTime = 0;
    player.set({ phase: "loading", error: null, intent: true });
    startPlayback(loadSeq);
    return;
  }
  void withChannel(source.channel.slug, (ch) => {
    if (player.get().source !== source) return;
    if (source.kind === "live") {
      if (ch.live) playLive(ch);
      else toast(t("The channel is offline", "Yayın şu an kapalı"));
    } else if (source.kind === "vod") return playVod(ch, source.vod);
    else return playClip(ch, source.clip);
  });
}

export function seekTo(t: number) {
  const { source, duration, phase } = player.get();
  if (!source || phase === "error") return;
  if (source.kind === "live") {
    if (!sync) return;
    const { start, edge } = clock.get();
    // Letting go near the right end means "live", not "two seconds ago".
    if (t >= edge - 1.5) {
      goLive();
      return;
    }
    sync.follow = false;
    video.currentTime = Math.max(t, start);
  } else {
    video.currentTime = Math.min(Math.max(0, t), duration || video.duration || 0);
    if (phase === "ended") {
      player.set({ phase: "waiting", intent: true });
      startPlayback(loadSeq);
    }
  }
  tick();
}

/** What a key, the wheel or a skip button just did, said briefly over the picture. */
export type Hud = { kind: "volume"; value: number; at: number } | { kind: "seek"; value: number; at: number };
export const hud = createStore({ last: null as Hud | null });

export function showVolume() {
  const { volume, muted } = prefs.get();
  hud.set({ last: { kind: "volume", value: muted ? 0 : volume, at: Date.now() } });
}

/** A step up from silence starts at zero, not at the volume before muting. */
export function nudgeVolume(by: number) {
  const { volume, muted } = prefs.get();
  setVolume((muted ? 0 : volume) + by);
  showVolume();
}

export function seekBy(dt: number) {
  const { source, phase } = player.get();
  if (!source || phase === "error") return;
  const from = video.currentTime;
  seekTo(from + dt);
  // What was really skipped: a live stream only goes back as far as it is buffered.
  const by = Math.round(video.currentTime - from);
  if (!by) return;
  const { last } = hud.get();
  const at = Date.now();
  // Presses in quick succession add up, as long as they go the same way.
  const run = last?.kind === "seek" && at - last.at < 800 && last.value > 0 === by > 0 ? last.value : 0;
  hud.set({ last: { kind: "seek", value: run + by, at } });
}

/** Chat answers a little after it happened. */
const LEAD_MS = 10_000;

/** Where in what is loaded the picture shows the moment `at`; null when it would have to be fetched. */
export function momentPosition(at: number): number | null {
  const { source } = player.get();
  if (source?.kind === "vod") return Math.max(0, (at - LEAD_MS - Date.parse(source.vod.startedAt)) / 1000);
  if (source?.kind !== "live") return null;
  const behind = (Date.now() - (at - LEAD_MS)) / 1000 - (liveLatency() ?? 3);
  const position = video.currentTime - behind;
  return position >= clock.get().start - 2 ? Math.max(position, clock.get().start) : null;
}

/** Goes back to a moment: at once while it is still held, otherwise in the broadcast's recording. */
export function playMoment(at: number) {
  const { source } = player.get();
  if (!source) return;
  const position = momentPosition(at);
  if (position !== null) seekTo(position);
  else void withChannel(source.channel.slug, (ch) => playFromStart(ch, at - LEAD_MS));
}

export function goLive() {
  if (!sync) return;
  sync.jump();
  if (!player.get().intent) player.set({ intent: true, phase: "waiting" });
  startPlayback(loadSeq);
  tick();
}

export function setLevel(index: number) {
  const { levels } = player.get();
  if (sync) sync.setLevel(index);
  else if (hls) hls.nextLevel = index;
  player.set({ level: index });
  prefs.set({ quality: index === -1 ? 0 : (levels.find((l) => l.index === index)?.height ?? 0) });
}

export function setSpeed(speed: number) {
  if (player.get().source?.kind === "live") return;
  video.playbackRate = speed;
  player.set({ speed });
}

/** Seconds between the broadcast reaching Kick and it being on screen; null when not live or unknown. */
export const liveLatency = () => sync?.latency ?? null;

export type PlaybackStats = {
  latency: number | null;
  buffer: number;
  width: number;
  height: number;
  fps: number;
  bitrate: number;
  bandwidth: number;
  dropped: number;
  total: number;
  rate: number;
};

export function playbackStats(): PlaybackStats {
  const q = video.getVideoPlaybackQuality();
  const level = hls?.levels[player.get().activeLevel];
  return {
    latency: liveLatency(),
    buffer: Math.max(0, clock.get().buffered - video.currentTime),
    width: video.videoWidth,
    height: video.videoHeight,
    fps: level?.frameRate ?? 0,
    bitrate: level?.bitrate ?? 0,
    bandwidth: prefs.get().bandwidth,
    dropped: q.droppedVideoFrames,
    total: q.totalVideoFrames,
    rate: video.playbackRate,
  };
}

export function setTheater(on: boolean) {
  if (on && !player.get().source) return;
  player.set({ theater: on });
}

export async function setFullscreen(on: boolean) {
  if (on && !player.get().source) return;
  player.set({ fullscreen: on });
  try {
    await getCurrentWindow().setFullscreen(on);
  } catch {
    // Without the window permission the overlay still fills the window, which is the best possible here.
  }
}

/** Moves the picture into a small window above every other program, or back. */
export async function togglePip() {
  if (player.get().pip) {
    await document.exitPictureInPicture().catch(() => {});
    return;
  }
  if (!player.get().source || video.readyState < 1) return;
  setPodcast(false);
  video.disablePictureInPicture = false;
  try {
    await video.requestPictureInPicture();
    if (player.get().fullscreen) await setFullscreen(false);
  } catch {
    video.disablePictureInPicture = true;
    toast(t("The floating window could not be opened", "Yüzen pencere açılamadı"));
  }
}

video.addEventListener("enterpictureinpicture", () => player.set({ pip: true }));
video.addEventListener("leavepictureinpicture", () => {
  video.disablePictureInPicture = true;
  player.set({ pip: false });
});

// ---------------------------------------------------------------- element events

function tick() {
  const t = video.currentTime;
  let buffered = 0;
  for (let i = 0; i < video.buffered.length; i++) {
    if (video.buffered.start(i) <= t + 0.5 && video.buffered.end(i) >= t) buffered = video.buffered.end(i);
  }
  const src = player.get().source;
  if (src?.kind === "live") {
    const b = video.buffered;
    // Only what is already here can be rewound to without a wait.
    const start = b.length ? b.start(0) : t;
    const newest = sync?.edge ?? t;
    const edge = Math.max(t, newest - (sync?.margin ?? 0));
    clock.set({ t, buffered, start, edge });
    player.set({ behindLive: !!sync && (!sync.follow || edge - t > 8) });
  } else {
    clock.set({ t, buffered, start: 0, edge: player.get().duration });
    if (Date.now() - lastProgressSave > 5000) saveProgress();
  }
  const { phase, intent } = player.get();
  if (intent && phase === "waiting" && !video.paused && !video.seeking && video.readyState >= 3) {
    player.set({ phase: "playing" });
  }
  if (phase !== "playing") healthySince = 0;
  else if (!healthySince) healthySince = Date.now();
  else if (Date.now() - healthySince > 20_000) attempts = 0;
}

video.addEventListener("timeupdate", tick);
video.addEventListener("progress", tick);
video.addEventListener("playing", () => {
  if (player.get().intent) player.set({ phase: "playing", error: null });
});
video.addEventListener("pause", () => {
  // Only a pause nobody asked for matters here: the system took the media away.
  const { intent, phase } = player.get();
  if (intent && phase === "playing" && !video.ended && hls) player.set({ intent: false, phase: "paused" });
  tick();
});
video.addEventListener("waiting", () => {
  const { intent, phase } = player.get();
  if (intent && phase === "playing") player.set({ phase: "waiting" });
});
video.addEventListener("ended", () => {
  const { source: src, phase } = player.get();
  if (!src || phase === "ended") return;
  if (src.kind === "vod" && src.vod.id === running?.id) {
    continueRunning(src, video.currentTime);
    return;
  }
  if (src?.kind === "vod") setProgress(src.vod.id, player.get().duration, player.get().duration);
  if (src?.kind === "live") {
    // The playlist was closed: the broadcast ended, or it restarted under a new address.
    reconnect(loadSeq, true);
    return;
  }
  player.set({ phase: "ended", intent: false });
});
video.addEventListener("loadedmetadata", () => {
  const src = player.get().source;
  if (src && src.kind !== "live" && Number.isFinite(video.duration) && video.duration > 0) {
    player.set({ duration: video.duration });
  }
});

// ---------------------------------------------------------------- media session (media keys)

function updateMediaSession(src: Source) {
  if (!("mediaSession" in navigator)) return;
  const art = sourceThumb(src);
  navigator.mediaSession.metadata = new MediaMetadata({
    title: sourceTitle(src),
    artist: src.channel.name,
    artwork: art ? [{ src: art }] : [],
  });
}

if ("mediaSession" in navigator) {
  navigator.mediaSession.setActionHandler("play", () => togglePlay());
  navigator.mediaSession.setActionHandler("pause", () => pause());
  navigator.mediaSession.setActionHandler("seekbackward", () => seekBy(-10));
  navigator.mediaSession.setActionHandler("seekforward", () => seekBy(10));
}

// ---------------------------------------------------------------- hooks

export function usePlayer<T>(select: (s: PlayerState) => T): T {
  return useStore(player, select);
}
