import Hls, { ErrorTypes, Events } from "hls.js";
import { api, toApiError } from "../api/commands";
import type { Channel } from "../api/types";
import { fetchQuery } from "../lib/query";
import { createIpcLoader } from "../player/ipcLoader";
import { LiveSync } from "../player/liveSync";
import { noteChannel } from "../state/live";
import { prefs } from "../state/prefs";

export type TilePhase = "loading" | "playing" | "waiting" | "offline" | "error";
export type TileState = {
  phase: TilePhase;
  channel: Channel | null;
  muted: boolean;
  volume: number;
  /** Chosen height; 0 follows the size of the picture. */
  quality: number;
  /** Heights Kick offers, best first. */
  heights: number[];
};

const RETRY_MS = [500, 1500, 3000, 6000, 12_000, 20_000];
const OFFLINE_CHECK_MS = 90_000;
/** After giving up in quick succession it still tries now and then: a stream left alone must come back. */
const ERROR_CHECK_MS = 60_000;

/** One stream of the multi view: its own video element, kept near live on its own. */
export class LiveTile {
  readonly slug: string;
  readonly video = document.createElement("video");
  state: TileState;
  private onChange: (s: TileState) => void;
  private hls: Hls | null = null;
  private sync: LiveSync | null = null;
  private timer = 0;
  private attempts = 0;
  private playingSince = 0;
  private closed = false;
  /** Grows with every start, so answers for an earlier one are dropped. */
  private run = 0;
  /** Height of the picture on screen, in device pixels. */
  private shown = 0;

  constructor(slug: string, sound: Pick<TileState, "muted" | "volume">, onChange: (s: TileState) => void) {
    this.slug = slug;
    this.onChange = onChange;
    this.state = { phase: "loading", channel: null, quality: 0, heights: [], ...sound };
    const v = this.video;
    v.className = "kv-video";
    v.playsInline = true;
    v.disableRemotePlayback = true;
    v.disablePictureInPicture = true;
    v.muted = sound.muted;
    v.volume = sound.volume;
    v.addEventListener("playing", () => {
      this.playingSince ||= Date.now();
      this.set({ phase: "playing" });
    });
    v.addEventListener("waiting", () => {
      if (this.state.phase === "playing") this.set({ phase: "waiting" });
    });
    v.addEventListener("ended", () => this.again());
    void this.load();
  }

  get latency() {
    return this.sync?.latency ?? null;
  }

  private set(patch: Partial<TileState>) {
    if (this.closed) return;
    this.state = { ...this.state, ...patch };
    this.onChange(this.state);
  }

  sound(patch: Partial<Pick<TileState, "muted" | "volume">>) {
    const { muted, volume } = { ...this.state, ...patch };
    this.video.muted = muted;
    this.video.volume = volume;
    this.set({ muted, volume });
  }

  setQuality(quality: number) {
    this.set({ quality });
    this.applyQuality();
  }

  /** Tells how tall the picture is, so a small one does not download a large stream. */
  resize(height: number) {
    if (Math.abs(height - this.shown) < 2) return;
    this.shown = height;
    this.sync?.limit(height);
  }

  private applyQuality() {
    const { quality } = this.state;
    this.sync?.setLevel(quality ? (this.hls?.levels.findIndex((l) => l.height === quality) ?? -1) : -1);
  }

  retry() {
    this.attempts = 0;
    this.set({ phase: "loading" });
    void this.load();
  }

  private detach() {
    window.clearTimeout(this.timer);
    this.sync?.destroy();
    this.sync = null;
    this.hls?.destroy();
    this.hls = null;
  }

  private async load() {
    const run = ++this.run;
    this.detach();
    try {
      const channel = await fetchQuery(`channel:${this.slug}`, () => api.channelGet(this.slug));
      if (this.closed || run !== this.run) return;
      noteChannel(channel);
      this.set({ channel });
      if (channel.live?.playbackUrl) {
        if (this.state.phase === "offline") this.set({ phase: "loading" });
        this.attach(channel.live.playbackUrl);
        return;
      }
      // Not live: look again now and then, and the picture starts by itself.
      this.video.removeAttribute("src");
      this.video.load();
      this.attempts = 0;
      this.set({ phase: "offline", heights: [] });
      this.timer = window.setTimeout(() => void this.load(), OFFLINE_CHECK_MS);
    } catch (e) {
      if (this.closed || run !== this.run) return;
      if (toApiError(e).kind === "notFound") this.set({ phase: "error" });
      else this.again();
    }
  }

  /** Starts over with a fresh address, waiting longer each time. */
  private again() {
    if (this.closed) return;
    this.run++;
    this.detach();
    if (this.playingSince && Date.now() - this.playingSince > 20_000) this.attempts = 0;
    this.playingSince = 0;
    if (this.attempts >= RETRY_MS.length) {
      this.set({ phase: "error" });
      this.timer = window.setTimeout(() => void this.load(), ERROR_CHECK_MS);
      return;
    }
    if (this.state.phase === "playing") this.set({ phase: "waiting" });
    this.timer = window.setTimeout(() => void this.load(), RETRY_MS[this.attempts++]);
  }

  private attach(url: string) {
    const h = new Hls({
      enableWorker: true,
      lowLatencyMode: false,
      backBufferLength: 10,
      maxBufferLength: 30,
      startPosition: -1,
      abrEwmaDefaultEstimate: prefs.get().bandwidth,
      loader: createIpcLoader({
        onPlaylist: (p) => this.sync?.onPlaylist(p),
        onFragment: (f) => this.sync?.onFragment(f),
      }),
    });
    h.config.progressive = true;
    this.hls = h;
    this.sync = new LiveSync(h, this.video, {
      mode: () => prefs.get().latency,
      bandwidth: prefs.get().bandwidth,
      // Streams share the line here: what one of them measures is not the speed of the line.
      onBandwidth: () => {},
      onDead: () => this.again(),
    });
    this.sync.limit(this.shown);
    h.on(Events.MANIFEST_PARSED, () => {
      this.set({ heights: [...new Set(h.levels.map((l) => l.height))].filter(Boolean).sort((a, b) => b - a) });
      this.applyQuality();
      this.video.play().catch((e: unknown) => {
        // Sound needs a click first in a fresh window; the picture does not.
        if (!(e instanceof DOMException && e.name === "NotAllowedError")) return;
        this.sound({ muted: true });
        this.video.play().catch(() => {});
      });
    });
    h.on(Events.ERROR, (_e, d) => {
      if (!d.fatal) return;
      if (d.type === ErrorTypes.MEDIA_ERROR && this.attempts === 0) {
        this.attempts++;
        h.recoverMediaError();
        this.video.play().catch(() => {});
      } else this.again();
    });
    h.loadSource(url);
    h.attachMedia(this.video);
  }

  destroy() {
    this.closed = true;
    this.detach();
    this.video.removeAttribute("src");
    this.video.load();
    this.video.remove();
  }
}
