import Hls, { Events } from "hls.js";
import { useEffect, useRef } from "react";
import { api, toApiError } from "../api/commands";
import { fetchQuery } from "../lib/query";
import { createIpcLoader } from "../player/ipcLoader";
import { usePref } from "../state/prefs";
import "./livePreview.css";

// Only the foreground player tracks latency, bandwidth, viewing credit and history.
const loader = createIpcLoader({});
const RETRIES = 3;
type Candidate = { ambient: boolean; start: () => () => void };
const visible = new Set<Candidate>();
let owner: Candidate | undefined;
let stop: (() => void) | undefined;
let timer: number | undefined;

/** A settled hover takes priority over the hero. Debounce its return between adjacent cards. */
function choose() {
  let next: Candidate | undefined;
  for (const candidate of visible) if (!next || !candidate.ambient) next = candidate;
  if (owner && !visible.has(owner)) {
    stop?.();
    stop = owner = undefined;
  }
  window.clearTimeout(timer);
  if (!next || next === owner) return;
  const selected = next;
  timer = window.setTimeout(() => {
    stop?.();
    owner = selected;
    stop = selected.start();
  }, next.ambient ? 500 : 260);
}

/** Returns its disposer. `failed` runs at most once, when the picture breaks or takes too long. */
function play(host: HTMLElement, url: string, failed: () => void) {
  const video = document.createElement("video");
  video.muted = video.defaultMuted = true;
  video.volume = 0;
  video.playsInline = true;
  video.disablePictureInPicture = true;
  video.disableRemotePlayback = true;
  const hls = new Hls({
    loader, autoStartLoad: false, lowLatencyMode: false, enableWorker: true,
    backBufferLength: 0, maxBufferLength: 6, maxMaxBufferLength: 12,
  });
  hls.config.progressive = true;
  const fail = () => {
    if (!video.parentNode) return;
    dispose();
    failed();
  };
  const timeout = window.setTimeout(fail, 9_000);
  function dispose() {
    if (!video.parentNode) return;
    window.clearTimeout(timeout);
    video.remove();
    video.pause();
    hls.destroy();
  }
  video.onplaying = () => {
    window.clearTimeout(timeout);
    video.dataset.playing = "";
    delete host.dataset.loading;
  };
  host.append(video);
  hls.on(Events.ERROR, (_, error) => { if (error.fatal) fail(); });
  hls.on(Events.MANIFEST_PARSED, () => {
    // Skip audio-only renditions. Fix quality before loading even the first segment.
    const levels = hls.levels;
    let level = levels.findIndex(l => l.height > 0);
    if (level < 0) level = 0;
    while (level + 1 < levels.length && levels[level + 1].height > 0 && levels[level + 1].height <= 360) level++;
    hls.startLevel = level;
    hls.loadLevel = level;
    hls.startLoad();
    void video.play().catch(fail);
  });
  hls.attachMedia(video);
  hls.loadSource(url);
  return dispose;
}

/** Place over a poster inside a positioned parent. No media nodes until the hover settles. */
export function LivePreview({ slug, active, ambient = false, sidebar = false }: { slug: string; active: boolean; ambient?: boolean; sidebar?: boolean }) {
  const enabled = usePref(sidebar ? "sidebarPreviews" : "livePreviews");
  const host = useRef<HTMLSpanElement>(null);
  useEffect(() => {
    const el = host.current;
    if (!el || !Hls.isSupported()) return;
    const candidate: Candidate = {
      ambient,
      start() {
        let cancelled = false;
        let again: number | undefined;
        let dispose: (() => void) | undefined;
        el.dataset.loading = "";
        // The poster stays underneath; passing failures are retried for a few seconds, an offline channel is not.
        const attempt = (left: number) => {
          const retry = () => {
            if (cancelled) return;
            if (left) again = window.setTimeout(attempt, 700 * 2 ** (RETRIES - left), left - 1);
            else delete el.dataset.loading;
          };
          void fetchQuery(`playback:${slug}`, () => api.livePlayback(slug), left === RETRIES ? 60_000 : 0).then((url) => {
            if (!cancelled) dispose = play(el, url, retry);
          }, (error: unknown) => {
            if (toApiError(error).kind !== "notFound") retry();
            else if (!cancelled) delete el.dataset.loading;
          });
        };
        attempt(RETRIES);
        return () => {
          cancelled = true;
          window.clearTimeout(again);
          delete el.dataset.loading;
          dispose?.();
        };
      },
    };
    let inView = false;
    const update = () => {
      if (inView && !document.hidden) visible.add(candidate);
      else visible.delete(candidate);
      choose();
    };
    const observer = new IntersectionObserver(([entry]) => {
      inView = entry.intersectionRatio >= 0.25;
      update();
    }, { threshold: 0.25 });
    observer.observe(el);
    document.addEventListener("visibilitychange", update);
    return () => {
      observer.disconnect();
      document.removeEventListener("visibilitychange", update);
      if (visible.delete(candidate)) choose();
    };
  }, [enabled, active, slug, ambient]);
  return enabled && active ? <span className="live-preview" ref={host} aria-hidden="true" /> : null;
}
