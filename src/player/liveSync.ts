/**
 * Keeps a live stream close to the broadcaster and picks its quality.
 *
 * The end of the buffer follows the encoder, because segments are appended while they are being
 * produced. So the distance between the playhead and the buffer's end is both the safety margin
 * and the delay we add. This holds that margin at a target: playing slightly faster when it is
 * larger, widening the target after a stall and narrowing it again once playback has been calm.
 */
import type Hls from "hls.js";
import type { FragmentReport } from "./ipcLoader";
import type { LivePlaylist } from "./playlist";

export type LatencyMode = "low" | "balanced" | "stable";

/** Smallest margin (s) to hold between the playhead and the newest received frame. */
const MARGIN: Record<LatencyMode, number> = { low: 1.2, balanced: 2.5, stable: 6 };
const TICK_MS = 250;
const WINDOW = 12; // ticks: the margin is judged by its lowest point over 3 s
const MAX_EXTRA = 5;
const CALM_MS = 45_000;

export class LiveSync {
  /** Off while the user deliberately watches from behind. */
  follow = true;
  /** Seconds between the broadcast reaching Kick and it being on screen; null until known. */
  latency: number | null = null;
  /** Kick's clock minus ours, in ms. */
  private offset = 0;
  private offsetKnown = false;
  private finishedAt: number | null = null;
  private extra = 0;
  private calmSince = performance.now();
  private samples: number[] = [];
  private timer: number;
  private playedOnce = false;
  private lastEnd = 0;
  private grewAt = performance.now();

  // quality
  private auto = true;
  private bandwidth: number;
  private holdMs = 20_000;
  private levelSince = performance.now();
  private raisedAt = -Infinity;
  /** Tallest picture worth loading by itself; 0 for no limit. */
  private tallest = 0;

  constructor(
    private hls: Hls,
    private video: HTMLVideoElement,
    private opts: { mode: () => LatencyMode; bandwidth: number; onBandwidth: (bps: number) => void; onDead: () => void },
  ) {
    this.bandwidth = opts.bandwidth;
    video.addEventListener("waiting", this.onStall);
    this.timer = window.setInterval(() => this.tick(), TICK_MS);
  }

  destroy() {
    window.clearInterval(this.timer);
    this.video.removeEventListener("waiting", this.onStall);
    this.video.playbackRate = 1;
  }

  get margin() {
    return MARGIN[this.opts.mode()] + this.extra;
  }

  /** The newest position that can be played. */
  get edge(): number {
    const b = this.video.buffered;
    return b.length ? b.end(b.length - 1) : 0;
  }

  // ---------------------------------------------------------------- position

  onPlaylist(p: LivePlaylist) {
    // The server time is stamped once, when the session begins, so every later reading of it is
    // older: the largest difference is the one taken closest to the stamp.
    if (p.clockOffset !== null) {
      this.offset = this.offsetKnown ? Math.max(this.offset, p.clockOffset) : p.clockOffset;
      this.offsetKnown = true;
    }
    this.finishedAt = p.finishedAt;
    if (this.playedOnce) return;
    // First start: aim at "now minus the margin", counted back from the end of the playlist,
    // which lies in the future because it lists segments that aren't finished yet.
    const running =
      this.finishedAt === null ? 0 : Math.max(0, Math.min(p.ahead, (Date.now() + this.offset - this.finishedAt) / 1000));
    this.hls.targetLatency = Math.max(0.5, p.ahead - running + this.margin + 0.5);
  }

  /** Jumps to the newest moment and stays with the broadcast. */
  jump() {
    this.follow = true;
    this.samples = [];
    const b = this.video.buffered;
    const n = b.length - 1;
    const sync = this.hls.liveSyncPosition;
    // After a long pause the buffer is old; hls.js then loads from its own live position.
    const fresh = n >= 0 && (sync === null || b.end(n) >= sync - 1);
    const to = fresh ? Math.max(b.start(n), b.end(n) - this.margin - 0.3) : sync;
    if (to !== null && Number.isFinite(to)) this.video.currentTime = to;
  }

  private onStall = () => {
    if (!this.playedOnce || this.video.seeking || this.video.paused || !this.follow) return;
    this.extra = Math.min(MAX_EXTRA, this.extra + 0.75);
    this.calmSince = performance.now();
    this.samples = [];
  };

  private tick() {
    const v = this.video;
    const now = performance.now();
    const end = this.edge;
    if (end > this.lastEnd + 0.05 || end < this.lastEnd - 1) {
      this.grewAt = now;
      this.lastEnd = end;
    }
    if (v.paused) {
      this.grewAt = now; // hls.js stops loading by itself once a paused buffer is full
      this.rate(1);
      return;
    }
    if (now - this.grewAt > 15_000 && end - v.currentTime < 1) {
      this.grewAt = now;
      this.opts.onDead();
      return;
    }
    const date = this.hls.playingDate;
    this.latency = date ? Math.max(0, (Date.now() + this.offset - date.getTime()) / 1000) : null;
    if (v.seeking || v.readyState < 3) return;
    this.playedOnce = true;

    const margin = end - v.currentTime;
    this.samples.push(margin);
    if (this.samples.length > WINDOW) this.samples.shift();
    this.quality(now, margin);

    if (!this.follow) {
      this.rate(1);
      return;
    }
    if (this.extra > 0 && now - this.calmSince > CALM_MS) {
      this.extra = Math.max(0, this.extra - 0.5);
      this.calmSince = now;
    }
    if (this.samples.length < WINDOW) return;
    const lowest = Math.min(...this.samples);
    const over = lowest - this.margin;
    if (over > 8) this.jump();
    else if (over > 2) this.rate(1.08);
    else if (over > 0.4 || (over > 0.05 && v.playbackRate > 1)) this.rate(1.04);
    else if (lowest < this.margin * 0.3) this.rate(0.97);
    else this.rate(1);
  }

  private rate(r: number) {
    if (this.video.playbackRate !== r) this.video.playbackRate = r;
  }

  // ---------------------------------------------------------------- quality

  /**
   * hls.js judges speed by how long a segment takes to load. Here segments arrive at the speed
   * they are produced, so it would always conclude the connection is barely fast enough.
   */
  startLevel(): number {
    const { levels } = this.hls;
    // The lowest one, which every limit allows.
    let best = levels.reduce((low, l, i) => (l.bitrate < levels[low].bitrate ? i : low), 0);
    levels.forEach((l, i) => {
      if (this.fits(i) && l.bitrate * 1.2 < this.bandwidth && l.bitrate >= levels[best].bitrate) best = i;
    });
    return best;
  }

  /** Automatic quality then stays at the smallest picture that still fills `height`. */
  limit(height: number) {
    this.tallest = height;
    const { levels, loadLevel } = this.hls;
    if (!this.auto || !levels.length || loadLevel < 0) return;
    const best = this.startLevel();
    // A picture that grew gets its sharper stream at once, as it would when opened at that size.
    if (!this.fits(loadLevel) || levels[best].bitrate > levels[loadLevel].bitrate) this.move(best, performance.now());
    else this.holdMs = Math.min(this.holdMs, 4000);
  }

  private fits(index: number): boolean {
    if (!this.tallest) return true;
    const { levels } = this.hls;
    const enough = levels.map((l) => l.height).filter((h) => h >= this.tallest * 0.9);
    return !enough.length || levels[index].height <= Math.min(...enough);
  }

  setLevel(index: number) {
    this.auto = index === -1;
    this.levelSince = performance.now();
    this.holdMs = 20_000;
    const level = this.auto ? this.startLevel() : index;
    if (!this.playedOnce) this.hls.startLevel = level;
    this.hls.loadLevel = level;
  }

  onFragment(r: FragmentReport) {
    if (r.bytes < 50_000 || r.ms <= 0) return;
    const bps = (r.bytes * 8000) / r.ms;
    // Only a segment that was already finished, or one that fell behind, says how fast we can go.
    const burst = r.ms < r.duration * 600;
    const slow = r.ms > r.duration * 1400 && r.duration > 1;
    if (burst) this.bandwidth = Math.max(bps, this.bandwidth * 0.7 + bps * 0.3);
    else if (slow) this.bandwidth = bps;
    else return;
    this.opts.onBandwidth(this.bandwidth);
  }

  private quality(now: number, margin: number) {
    if (!this.auto) return;
    const { levels, loadLevel } = this.hls;
    const here = levels[loadLevel];
    if (!here) return;
    const order = levels.map((_, i) => i).sort((a, b) => levels[a].bitrate - levels[b].bitrate);
    const at = order.indexOf(loadLevel);
    const held = now - this.levelSince;
    const struggling = (this.extra >= 1.5 && now - this.calmSince < 5000) || (margin < 0.4 && this.bandwidth < here.bitrate);
    if (struggling && at > 0 && held > 6000) {
      // Going up didn't hold: wait longer before trying again.
      if (now - this.raisedAt < 40_000) this.holdMs = Math.min(300_000, this.holdMs * 2);
      this.bandwidth = Math.min(this.bandwidth, here.bitrate);
      this.move(order[at - 1], now);
    } else if (at < order.length - 1 && this.fits(order[at + 1]) && held > this.holdMs && now - this.calmSince > this.holdMs) {
      this.raisedAt = now;
      this.move(order[at + 1], now);
    }
  }

  private move(level: number, now: number) {
    this.levelSince = now;
    this.hls.loadLevel = level; // from the next segment on, without dropping what is buffered
  }
}
