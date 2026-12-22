import Hls, { Events } from "hls.js";
import { useEffect, useRef } from "react";
import { recordingUrl, usePlayer, video } from "../state/player";
import { usePref } from "../state/prefs";

const frames: { time: number; image: HTMLCanvasElement }[] = [];

/** Sample only the visible main player. Live previews never open a second stream. */
export function useFrameSamples(active: boolean) {
  const ambient = usePref("ambientLight");
  const source = usePlayer(s => s.source);
  useEffect(() => {
    if (!active || !source || (!ambient && source.kind !== "live")) return;
    const surface = video.closest<HTMLElement>(".surface");
    if (!surface) return;
    const light = document.createElement("canvas");
    light.width = 8;
    light.height = 4;
    const ctx = ambient ? light.getContext("2d", { willReadFrequently: true }) : null;
    let last = -Infinity;
    const sample = () => {
      const time = video.currentTime;
      if (document.hidden || video.readyState < 2 || Math.abs(time - last) < 1) return;
      last = time;
      if (source.kind === "live") {
        const image = frames.length >= 60 ? frames.shift()!.image : document.createElement("canvas");
        image.width = 144;
        image.height = 81;
        image.getContext("2d")?.drawImage(video, 0, 0, 144, 81);
        frames.push({ time, image });
      }
      if (ctx) {
        ctx.drawImage(video, 0, 0, 8, 4);
        const pixels = ctx.getImageData(0, 0, 8, 4).data;
        let r = 0, g = 0, b = 0;
        for (let i = 0; i < pixels.length; i += 4) {
          r += pixels[i]; g += pixels[i + 1]; b += pixels[i + 2];
        }
        surface.style.setProperty("--ambient", `rgb(${r / 32} ${g / 32} ${b / 32} / .55)`);
      }
    };
    sample();
    video.addEventListener("timeupdate", sample);
    return () => {
      video.removeEventListener("timeupdate", sample);
      surface.style.removeProperty("--ambient");
      frames.length = 0;
    };
  }, [active, ambient, source]);
}

export function FramePreview({ time }: { time: number }) {
  const canvas = useRef<HTMLCanvasElement>(null);
  const source = usePlayer(s => s.source);
  const decoder = useRef<HTMLVideoElement | null>(null);
  const requested = useRef(time);
  useEffect(() => {
    const el = canvas.current!;
    el.hidden = true;
    requested.current = time;
    if (source?.kind === "live") {
      let distance = 2;
      for (const frame of frames) {
        const d = Math.abs(frame.time - time);
        if (d < distance) {
          distance = d;
          el.getContext("2d")?.drawImage(frame.image, 0, 0);
          el.hidden = false;
        }
      }
      return;
    }
    const timer = window.setTimeout(() => {
      const media = decoder.current;
      if (media && media.readyState >= 1) media.currentTime = time;
    }, 175);
    return () => clearTimeout(timer);
  }, [time, source]);

  useEffect(() => {
    const url = recordingUrl();
    if (!url) return;
    const el = canvas.current!;
    let hls: Hls | undefined;
    const timer = window.setTimeout(() => {
      const media = document.createElement("video");
      decoder.current = media;
      media.muted = true;
      media.onloadedmetadata = () => { media.currentTime = requested.current; };
      media.onseeked = () => {
        if (Math.abs(media.currentTime - requested.current) > 0.5 || media.readyState < 2) return;
        el.getContext("2d")?.drawImage(media, 0, 0, 144, 81);
        el.hidden = false;
      };
      const stream = new Hls({ autoStartLoad: false, maxBufferLength: 3, maxMaxBufferLength: 6, backBufferLength: 0 });
      hls = stream;
      stream.on(Events.MANIFEST_PARSED, () => {
        const level = Math.max(0, stream.levels.findIndex(l => l.height > 0));
        stream.startLevel = stream.loadLevel = level;
        stream.startLoad(requested.current);
      });
      stream.attachMedia(media);
      stream.loadSource(url);
    }, 220);
    return () => {
      clearTimeout(timer);
      if (decoder.current) decoder.current.onloadedmetadata = decoder.current.onseeked = null;
      hls?.destroy();
      decoder.current = null;
    };
  }, [source]);
  return <canvas ref={canvas} className="frame-preview" width={144} height={81} aria-hidden="true" />;
}
