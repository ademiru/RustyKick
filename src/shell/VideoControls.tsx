import { useEffect, useState } from "react";
import { fmtClock, fmtInt } from "../lib/format";
import { t } from "../lib/i18n";
import { useStore } from "../lib/store";
import { hud, nudgeVolume, playbackStats, setFullscreen, setTheater, sourceTitle, usePlayer, type PlaybackStats } from "../state/player";
import { prefs, usePref } from "../state/prefs";
import "../state/playerLook";
import { openStreamer, useCinema } from "../state/view";
import { Avatar, IconButton } from "../ui/common";
import { GlassLens } from "../ui/Glass";
import { Icon } from "../ui/Icon";
import { BackToLive, CaptureButtons, Duration, Elapsed, GrabsButton, LiveDelay, MomentsButton, PlayButton, SettingsButton, SkipButton, Timeline, useBehindLive, ViewButtons, Volume } from "./controls";
import { openPlayerLook } from "./panels";
import { fmtBitrate, fmtSeconds, fmtSpeed, fmtVolume } from "./playbackFormat";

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
      timer = window.setTimeout(sleep, prefs.get().controlsHide * 1000);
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
  const source = usePlayer((s) => s.source);
  const floating = usePlayer((s) => s.slot === "mini");
  const behind = useBehindLive();
  const live = source?.kind === "live";
  const line = usePref("timelineOpen");
  const hidden = usePref("playerHidden");
  const [expanded, setExpanded] = useState(false);
  // The scrolled-off stage stays mounted. Only the visible surface needs a playback clock.
  if (floating !== mini) return null;
  return (
    <>
      {cinema && (
        <div className="vc-top" data-tauri-drag-region={fullscreen ? undefined : ""} {...own}>
          {source && !hidden.includes("title") && (
            <div className="vc-island vc-title">
              <button type="button" className="vc-streamer" data-tip={t("Go to channel", "Kanala git")} data-tip-side="bottom" onClick={() => openStreamer(source.channel.slug)}>
                <Avatar src={source.channel.avatar} name={source.channel.name} size={26} />
                <strong>{source.channel.name}</strong>
              </button>
              <span>{sourceTitle(source)}</span>
            </div>
          )}
          <button
            type="button"
            className="vc-island vc-exit"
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
        {line ? (
          <div className="vc-island vc-line">
            {!live ? <Elapsed /> : behind && <BackToLive />}
            <Timeline />
            {!live && <Duration />}
            <span className="vc-line-tools">
              <IconButton variant="glyph" className="vc-tune" icon="sliders" tip={t("Customize player", "Oynatıcıyı özelleştir")} data-popover-anchor="" onClick={(e) => openPlayerLook(e.currentTarget)} />
              <IconButton variant="glyph" icon="chevronDown" tip={t("Hide the timeline", "Zaman çizgisini gizle")} onClick={() => prefs.set({ timelineOpen: false })} />
            </span>
            <GlassLens />
          </div>
        ) : (
          <button type="button" className="vc-island vc-handle" data-tip={t("Show the timeline", "Zaman çizgisini göster")} aria-label={t("Show the timeline", "Zaman çizgisini göster")} onClick={() => prefs.set({ timelineOpen: true })}>
            <i />
          </button>
        )}
        <div className="vc-row">
          <div className="vc-side">
            <div className="vc-island">
              <Volume />
            </div>
            <div
              className="vc-island vc-tools"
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
                <MomentsButton />
                <CaptureButtons />
                <GrabsButton />
                <SettingsButton />
              </div>
              <GlassLens />
            </div>
          </div>
          <div className="vc-island">
            {!hidden.includes("skip") && <SkipButton back />}
            <PlayButton />
            {!hidden.includes("skip") && <SkipButton />}
            <GlassLens />
          </div>
          <div className="vc-side">
            <div className="vc-island vc-right">
              {live && (!behind ? !hidden.includes("delay") && <LiveDelay /> : !line && <BackToLive />)}
              <ViewButtons />
              <GlassLens />
            </div>
          </div>
        </div>
      </div>
    </>
  );
}

/** Wheel over a window-filling video changes the volume. */
export function wheelVolume(e: React.WheelEvent) {
  nudgeVolume(e.deltaY < 0 ? 0.05 : -0.05);
}

const HUD_MS = 800;

/** Answers keys and the wheel over the picture, where the controls may be asleep. */
export function Feedback() {
  const last = useStore(hud, (s) => s.last);
  const [gone, setGone] = useState(last?.at);
  useEffect(() => {
    if (!last) return;
    const id = window.setTimeout(() => setGone(last.at), HUD_MS);
    return () => window.clearTimeout(id);
  }, [last]);
  if (!last || last.at === gone) return null;
  if (last.kind === "volume") {
    return (
      <div className="hud hud-volume tnum" role="status">
        <Icon name={!last.value ? "volumeOff" : last.value < 0.5 ? "volumeLow" : "volume"} size={18} />
        <span className="hud-bar"><i style={{ transform: `scaleX(${last.value})` }} /></span>
        {fmtVolume(last.value)}
      </div>
    );
  }
  const by = Math.abs(last.value);
  return (
    <div className="hud hud-seek tnum" data-back={last.value < 0 ? "" : undefined} role="status">
      {last.value < 0 ? "−" : "+"}{by < 60 ? t(`${by} s`, `${by} sn`) : fmtClock(by)}
    </div>
  );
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
