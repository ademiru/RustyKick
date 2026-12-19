import { useEffect, useState } from "react";
import { fmtInt } from "../lib/format";
import { t } from "../lib/i18n";
import { playbackStats, setFullscreen, setTheater, setVolume, sourceTitle, usePlayer, type PlaybackStats } from "../state/player";
import { prefs, usePref } from "../state/prefs";
import { useCinema } from "../state/view";
import { IconButton } from "../ui/common";
import { Icon } from "../ui/Icon";
import { CaptureButtons, GrabsButton, PlayButtons, Progress, Quality, SettingsButton, ViewButtons, Volume } from "./controls";
import { fmtBitrate, fmtSeconds, fmtSpeed } from "./playbackFormat";

const IDLE_MS = 2500;

/** True while the pointer moves over the surface or a panel opened from it is in use. */
export function useAwake(host: React.RefObject<HTMLElement | null>) {
  const [awake, setAwake] = useState(false);
  useEffect(() => {
    const el = host.current;
    if (!el) return;
    let timer = 0;
    const sleep = () => {
      // Never hide controls from under the pointer or an open menu.
      if (el.querySelector(".vc:hover, .vc-top:hover, .slider[data-dragging]") || document.querySelector(".menu, .popover")) {
        timer = window.setTimeout(sleep, 500);
        return;
      }
      setAwake(false);
    };
    const wake = () => {
      setAwake(true);
      window.clearTimeout(timer);
      timer = window.setTimeout(sleep, IDLE_MS);
    };
    const leave = () => {
      window.clearTimeout(timer);
      timer = window.setTimeout(sleep, 300);
    };
    el.addEventListener("pointermove", wake);
    el.addEventListener("pointerdown", wake);
    el.addEventListener("pointerleave", leave);
    return () => {
      window.clearTimeout(timer);
      el.removeEventListener("pointermove", wake);
      el.removeEventListener("pointerdown", wake);
      el.removeEventListener("pointerleave", leave);
    };
  }, [host]);
  return awake;
}

const own = {
  onClick: (e: React.MouseEvent) => e.stopPropagation(),
  onDoubleClick: (e: React.MouseEvent) => e.stopPropagation(),
};

/** The same transport and tools follow the picture, including into the corner. */
export function VideoControls({ mini = false }: { mini?: boolean }) {
  const cinema = useCinema();
  const fullscreen = usePlayer((s) => s.fullscreen);
  const title = usePlayer((s) => (s.source ? `${s.source.channel.name} · ${sourceTitle(s.source)}` : ""));
  const floating = usePlayer((s) => s.slot === "mini");
  const [expanded, setExpanded] = useState(false);
  // The scrolled-off stage stays mounted. Only the visible surface needs a playback clock.
  if (floating !== mini) return null;
  return (
    <>
      {cinema && (
        <div className="vc-top" data-tauri-drag-region={fullscreen ? undefined : ""} {...own}>
          <span className="vc-title">{title}</span>
          <button
            type="button"
            className="vc-exit"
            onClick={() => {
              if (fullscreen) void setFullscreen(false);
              setTheater(false);
            }}
          >
            <Icon name="x" size={12} />
            {t("Exit", "Çık")}
            <kbd>Esc</kbd>
          </button>
        </div>
      )}
      <div className="vc" {...own}>
        <Progress />
        <div className="vc-row">
          <div className="vc-group">
            <PlayButtons />
            <Volume />
          </div>
          <div className="vc-group">
            <div
              className="vc-tools"
              onBlur={(e) => {
                if (!e.currentTarget.contains(e.relatedTarget)) setExpanded(false);
              }}
              onKeyDown={(e) => {
                if (expanded && e.key === "Escape") {
                  e.stopPropagation();
                  setExpanded(false);
                  e.currentTarget.querySelector<HTMLButtonElement>(".vc-more")?.focus();
                }
              }}
            >
              <IconButton
                className="vc-more"
                variant="glyph"
                icon="more"
                tip={t("More player controls", "Diğer oynatıcı kontrolleri")}
                aria-expanded={expanded}
                onClick={() => setExpanded(!expanded)}
              />
              <div className="vc-tools-row">
                <Quality />
                <CaptureButtons />
                <GrabsButton />
                <SettingsButton />
              </div>
            </div>
            <ViewButtons />
          </div>
        </div>
      </div>
    </>
  );
}

/** Wheel over a window-filling video changes the volume. */
export function wheelVolume(e: React.WheelEvent) {
  const { volume, muted } = prefs.get();
  setVolume((muted ? 0 : volume) + (e.deltaY < 0 ? 0.05 : -0.05));
}

export function StatsOverlay({ mini = false }: { mini?: boolean }) {
  const floating = usePlayer((s) => s.slot === "mini");
  const open = usePref("statsOpen") && floating === mini;
  const [s, setS] = useState<PlaybackStats | null>(null);
  useEffect(() => {
    if (!open) return;
    const read = () => setS(playbackStats());
    read();
    const id = window.setInterval(read, 1000);
    return () => window.clearInterval(id);
  }, [open]);
  if (!open || !s || !s.width) return null;
  const rows: [string, string][] = [
    [t("Video", "Görüntü"), `${s.width}×${s.height}${s.fps ? ` · ${Math.round(s.fps)} fps` : ""}`],
    [t("Bitrate", "Bit hızı"), s.bitrate ? fmtBitrate(s.bitrate) : t("unknown", "bilinmiyor")],
  ];
  if (s.latency !== null) rows.push([t("Latency", "Gecikme"), fmtSeconds(s.latency)]);
  rows.push(
    [t("Buffer", "Tampon"), fmtSeconds(s.buffer)],
    [t("Dropped frames", "Atlanan kare"), `${fmtInt(s.dropped)} / ${fmtInt(s.total)}`],
    [t("Speed", "Hız"), fmtSpeed(s.rate)],
  );
  return (
    <dl className="stats tnum" {...own}>
      <button type="button" className="stats-x" aria-label={t("Close stats", "İstatistikleri kapat")} onClick={() => prefs.set({ statsOpen: false })}>
        <Icon name="x" size={12} />
      </button>
      {rows.map(([k, v]) => (
        <div key={k}>
          <dt>{k}</dt>
          <dd>{v}</dd>
        </div>
      ))}
    </dl>
  );
}
