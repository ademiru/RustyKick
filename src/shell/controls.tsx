import { useEffect, useRef, useState } from "react";
import { fmtClock } from "../lib/format";
import { t } from "../lib/i18n";
import { useStore } from "../lib/store";
import { useChatOpen } from "../state/chat";
import { copyScreenshot, download, recordingOf, saveScreenshot, toggleRecording, useGrabs } from "../state/grabs";
import {
  clock,
  goLive,
  liveLatency,
  seekBy,
  seekTo,
  setFullscreen,
  momentPosition,
  nudgeVolume,
  setPodcast,
  setTheater,
  setVolume,
  toggleMute,
  togglePip,
  togglePlay,
  usePlayer,
  video,
} from "../state/player";
import { useMoments } from "../state/moments";
import { prefs } from "../state/prefs";
import { toggleChat, useChatShown, useCinema } from "../state/view";
import { IconButton, LiveDot, useNow } from "../ui/common";
import { Icon } from "../ui/Icon";
import { openMenu } from "../ui/Menu";
import { ChatPulse } from "./ChatPulse";
import { openGrabs, openMoments, openPlayerPanel } from "./panels";
import { fmtSeconds, fmtSpeed, fmtVolume } from "./playbackFormat";
import { Slider } from "./Slider";

// The same controls appear in the player bar and over the video.

/** Media time that advances per frame while playing, without re-rendering the whole bar. */
function useFrameTime(active: boolean) {
  const [time, setTime] = useState(() => video.currentTime);
  const clockT = useStore(clock, (c) => c.t);
  useEffect(() => {
    if (!active) return;
    let raf = 0;
    const loop = () => {
      setTime(video.currentTime);
      raf = requestAnimationFrame(loop);
    };
    raf = requestAnimationFrame(loop);
    return () => cancelAnimationFrame(raf);
  }, [active]);
  return active ? time : clockT;
}

export function PlayButton() {
  const intent = usePlayer((s) => s.intent);
  const phase = usePlayer((s) => s.phase);
  const idle = usePlayer((s) => !s.source);
  const label = intent
    ? t("Pause", "Duraklat")
    : phase === "ended"
      ? t("Replay", "Tekrar oynat")
      : phase === "error"
        ? t("Try again", "Tekrar dene")
        : t("Play", "Oynat");
  return (
    <button
      type="button"
      className="play-btn"
      disabled={idle}
      data-tip={label}
      data-tip-key={t("Space", "Boşluk")}
      aria-label={label}
      onClick={togglePlay}
    >
      <Icon name={intent ? "pause" : "play"} size={22} />
    </button>
  );
}

export function SkipButton({ back = false }: { back?: boolean }) {
  const idle = usePlayer((s) => !s.source);
  return back
    ? <IconButton variant="glyph" className="vc-skip" icon="back10" tip={t("Back 10 seconds", "10 sn geri")} tipKey="←" disabled={idle} onClick={() => seekBy(-10)} />
    : <IconButton variant="glyph" className="vc-skip" icon="fwd10" tip={t("Forward 10 seconds", "10 sn ileri")} tipKey="→" disabled={idle} onClick={() => seekBy(10)} />;
}

export function Timeline() {
  const source = usePlayer((s) => s.source);
  const playing = usePlayer((s) => s.phase === "playing");
  const behind = usePlayer((s) => s.behindLive);
  const dur = usePlayer((s) => s.duration) || 0;
  const { buffered, start, edge } = useStore(clock, (c) => c);
  const chatPulse = useStore(prefs, (s) => s.chatPulse);
  const podcast = useStore(prefs, (s) => s.podcast);
  const moments = useMoments();
  const live = source?.kind === "live";
  // At the live edge the bar is simply full; no need to follow every frame.
  const time = useFrameTime(playing && (!live || behind));

  if (live) {
    const span = Math.max(1, edge - start);
    const at = behind ? Math.min(1, Math.max(0, (time - start) / span)) : 1;
    return (
      <Slider
        label={t("Live stream position", "Canlı yayın konumu")}
        className="vc-timeline"
        value={at}
        buffered={1}
        wave={chatPulse ? (shown) => <ChatPulse slug={source.channel.slug} start={start} span={span} at={shown} /> : undefined}
        disabled={edge - start < 3}
        format={(v) => (v > 0.98 ? t("Live", "Canlı") : `-${fmtClock((1 - v) * span)}`)}
        marks={moments.map((m) => momentPosition(m.at)).filter((p) => p !== null).map((p) => (p - start) / span).filter((v) => v > 0.01 && v < 0.99)}
        previewTime={podcast ? undefined : (v) => start + v * span}
        onCommit={(v) => seekTo(start + v * span)}
      />
    );
  }
  const idle = !source;
  return (
    <div
      // The wheel over the bar nudges by 5 seconds (1 with Shift): finer than any drag on a long VOD.
      onWheel={(e) => {
        // Windows turns Shift+wheel into horizontal scrolling.
        const delta = e.deltaY || e.deltaX;
        if (idle || !dur || !delta) return;
        e.stopPropagation();
        const step = e.shiftKey ? 1 : 5;
        seekBy(delta > 0 ? -step : step);
      }}
    >
      <Slider
        label={t("Playback position", "Konum")}
        className="vc-timeline"
        value={dur ? Math.min(1, time / dur) : 0}
        buffered={dur ? buffered / dur : 0}
        disabled={idle || !dur}
        format={(v) => fmtClock(v * dur)}
        marks={dur ? moments.map((m) => momentPosition(m.at)! / dur).filter((v) => v <= 1) : undefined}
        previewTime={podcast ? undefined : (v) => Math.min(v * dur, Math.max(0, dur - 0.1))}
        step={dur ? 10 / dur : 0.05}
        onCommit={(v) => seekTo(v * dur)}
      />
    </div>
  );
}

/** Where a recording or clip stands; its length waits at the other end of the line. */
export function Elapsed() {
  return <b className="vc-time tnum">{fmtClock(useStore(clock, (c) => Math.floor(c.t)))}</b>;
}

/** The length; a click turns it into what is left. */
export function Duration() {
  const total = usePlayer((s) => s.duration) || 0;
  const [left, setLeft] = useState(false);
  const at = useStore(clock, (c) => (left ? Math.floor(c.t) : 0));
  return (
    <button type="button" className="vc-time tnum" data-tip={left ? t("Show length", "Toplam süreyi göster") : t("Show time left", "Kalan süreyi göster")} onClick={() => setLeft(!left)}>
      {left && "-"}{fmtClock(Math.max(0, total - at))}
    </button>
  );
}

/** Playing a live stream, but not its newest moment. */
export const useBehindLive = () => usePlayer((s) => s.source?.kind === "live" && (s.behindLive || !s.intent));

/** At the live moment: a dot and how far behind the broadcast the picture is. */
export function LiveDelay() {
  useNow(1000);
  const latency = liveLatency();
  return (
    <span className="live-delay tnum" data-tip={t("Live · delay between the streamer and your screen", "Canlı · yayıncıyla ekranın arasındaki gecikme")}>
      <LiveDot />{latency !== null && <span>{fmtSeconds(latency)}</span>}
    </span>
  );
}

/** The way back once playback fell behind. */
export function BackToLive() {
  useNow(1000);
  const { t: at, edge } = clock.get();
  const lag = Math.floor(edge - at);
  return (
    <button type="button" className="live-btn tnum" data-tip={t("Jump to live", "Yayının şu anına git")} onClick={goLive}>
      {t("Back to live", "Canlıya dön")}{lag >= 3 && <span>-{fmtClock(lag)}</span>}
    </button>
  );
}

export function Volume() {
  const volume = useStore(prefs, (s) => s.volume);
  const muted = useStore(prefs, (s) => s.muted);
  const off = muted || volume === 0;
  const el = useRef<HTMLDivElement>(null);
  useEffect(() => {
    // Not React's onWheel: that one is passive, and the page would scroll along.
    const wheel = (e: WheelEvent) => {
      if (!e.deltaY) return;
      e.preventDefault();
      e.stopPropagation();
      nudgeVolume(e.deltaY < 0 ? 0.05 : -0.05);
    };
    const host = el.current!;
    host.addEventListener("wheel", wheel, { passive: false });
    return () => host.removeEventListener("wheel", wheel);
  }, []);
  return (
    <div ref={el} className="pb-volume">
      <IconButton
        variant="glyph"
        icon={off ? "volumeOff" : volume < 0.5 ? "volumeLow" : "volume"}
        tip={off ? t("Unmute", "Sesi aç") : t("Mute", "Sessiz")}
        tipKey="M"
        onClick={toggleMute}
      />
      <Slider
        label={t("Volume", "Ses")}
        className="slider-volume"
        value={off ? 0 : volume}
        format={fmtVolume}
        onInput={setVolume}
      />
    </div>
  );
}

/** What the picture runs at, and the way to everything that changes it. */
export function SettingsButton() {
  const levels = usePlayer((s) => s.levels);
  const shown = usePlayer((s) => (s.level === -1 ? s.activeLevel : s.level));
  const speed = usePlayer((s) => s.speed);
  const podcast = useStore(prefs, (s) => s.podcast);
  const label = [!podcast && levels.find((l) => l.index === shown)?.label, speed !== 1 && fmtSpeed(speed)].filter(Boolean).join(" · ");
  const tip = t("Quality, speed and picture", "Kalite, hız ve görüntü");
  return (
    <button type="button" className="pb-quality tnum" data-tip={tip} aria-label={label ? `${tip}, ${label}` : tip} data-popover-anchor="" onClick={(e) => openPlayerPanel(e.currentTarget)}>
      {label}
      <Icon name="settings" size={20} />
    </button>
  );
}

/** Screenshot, recording and downloads for what is playing. */
export function CaptureButtons() {
  const source = usePlayer((s) => s.source);
  const recording = recordingOf(useGrabs(), source?.channel.slug);
  const hidden = useStore(prefs, (s) => s.playerHidden);
  const recordLabel = recording ? t("Stop recording", "Kaydı bitir") : t("Record stream", "Yayını kaydet");

  const downloadMenu = (el: HTMLElement) => {
    if (!source || source.kind === "live") return;
    if (source.kind === "clip") {
      download(source);
      return;
    }
    const time = video.currentTime;
    const end = source.vod.durationMs / 1000;
    const part = (from: number, to: number): [number, number] => [Math.max(0, from), Math.min(end, to)];
    openMenu(
      el,
      [
        { header: t("Download in original quality", "Orijinal kalitede indir") },
        { label: t("Entire stream", "Yayının tamamı"), hint: fmtClock(end), onSelect: () => download(source) },
        { label: t("Last minute", "Son 1 dakika"), disabled: time < 5, onSelect: () => download(source, part(time - 60, time)) },
        { label: t("Last 5 minutes", "Son 5 dakika"), disabled: time < 5, onSelect: () => download(source, part(time - 300, time)) },
        { label: t("Next 10 minutes", "Buradan sonraki 10 dakika"), onSelect: () => download(source, part(time, time + 600)) },
        { label: t("From here to the end", "Buradan sona kadar"), hint: fmtClock(end - time), onSelect: () => download(source, part(time, end)) },
      ],
      { side: "top", align: "end" },
    );
  };

  return (
    <>
      {!hidden.includes("camera") && <IconButton
        variant="glyph"
        icon="camera"
        tip={t("Screenshot", "Ekran görüntüsü")}
        tipKey="S"
        disabled={!source}
        onClick={(e) =>
          openMenu(
            e.currentTarget,
            [
              { label: t("Save to file", "Dosyaya kaydet"), icon: "download", hint: "S", onSelect: () => void saveScreenshot() },
              { label: t("Copy", "Kopyala"), icon: "copy", onSelect: () => void copyScreenshot() },
            ],
            { side: "top", align: "end" },
          )
        }
      />}
      {/* A running recording keeps its stop button. */}
      {hidden.includes("record") && !recording ? null : source?.kind === "live" ? (
        <button
          type="button"
          className="rec-btn tnum"
          data-on={recording ? "" : undefined}
          data-tip={recordLabel}
          aria-label={recordLabel}
          onClick={() => toggleRecording(source)}
        >
          <Icon name={recording ? "stop" : "record"} size={14} />
          {recording && fmtClock(recording.seconds)}
        </button>
      ) : (
        <IconButton variant="glyph" icon="download" tip={t("Download", "İndir")} disabled={!source} onClick={(e) => downloadMenu(e.currentTarget)} />
      )}
    </>
  );
}

/** Where chat burst. */
export function MomentsButton() {
  const count = useMoments().length;
  const hidden = useStore(prefs, (s) => s.playerHidden.includes("moments"));
  const clip = usePlayer((s) => s.source?.kind === "clip");
  if (hidden || clip) return null;
  const tip = t("Highlights", "Öne çıkan anlar");
  return (
    <IconButton variant="glyph" className="vc-moments" icon="star" tip={count ? `${tip} · ${count}` : tip} data-count={count ? Math.min(99, count) : undefined} data-popover-anchor=""
      onClick={(e) => openMoments(e.currentTarget)} />
  );
}

/** Recordings and downloads of this session; only there once something was started. */
export function GrabsButton() {
  const list = useGrabs();
  const active = list.filter((g) => g.state === "running").length;
  if (!list.length) return null;
  return (
    <IconButton
      variant="glyph"
      icon="download"
      tip={active
        ? t(`Recordings and downloads: ${active} in progress`, `${active} kayıt ya da indirme sürüyor`)
        : t("Recordings and downloads", "Kayıtlar ve indirmeler")}
      active={active > 0}
      data-popover-anchor=""
      onClick={(e) => openGrabs(e.currentTarget)}
    />
  );
}

export function ViewButtons() {
  const idle = usePlayer((s) => !s.source);
  const theater = usePlayer((s) => s.theater);
  const fullscreen = usePlayer((s) => s.fullscreen);
  const pip = usePlayer((s) => s.pip);
  const cinema = useCinema();
  const chatShown = useChatShown();
  const available = useChatOpen();
  const podcast = useStore(prefs, (s) => s.podcast);
  const hidden = useStore(prefs, (s) => s.playerHidden);
  return (
    <>
      {!hidden.includes("chat") && <IconButton
        variant="glyph"
        icon="chat"
        className="vc-chat"
        tip={chatShown ? t("Hide chat", "Sohbeti gizle") : t("Show chat", "Sohbeti göster")}
        tipKey="C"
        active={chatShown}
        disabled={!available}
        onClick={toggleChat}
      />}
      {!hidden.includes("podcast") && <IconButton
        variant="glyph"
        icon="podcast"
        className="vc-podcast"
        tip={podcast ? t("Show the picture", "Görüntüyü aç") : t("Podcast mode · sound only", "Podcast modu · yalnızca ses")}
        tipKey="A"
        active={podcast}
        disabled={idle}
        onClick={() => setPodcast(!podcast)}
      />}
      {!hidden.includes("pip") && <IconButton
        variant="glyph"
        icon="mini"
        className="vc-pip"
        tip={pip ? t("Close the floating window", "Yüzen pencereyi kapat") : t("Float above other windows", "Diğer pencerelerin üstünde izle")}
        tipKey="P"
        active={pip}
        disabled={idle}
        onClick={() => void togglePip()}
      />}
      {!hidden.includes("theater") && <IconButton
        variant="glyph"
        icon="theater"
        tip={cinema && !fullscreen ? t("Exit theater mode", "Sinema modundan çık") : t("Theater mode", "Sinema modu")}
        tipKey="T"
        active={theater && !fullscreen}
        disabled={idle}
        onClick={() => {
          if (fullscreen) void setFullscreen(false);
          setTheater(fullscreen || !theater);
        }}
      />}
      <IconButton
        variant="glyph"
        icon={fullscreen ? "fullscreenExit" : "fullscreen"}
        tip={fullscreen ? t("Exit fullscreen", "Tam ekrandan çık") : t("Fullscreen", "Tam ekran")}
        tipKey="F"
        disabled={idle}
        onClick={() => void setFullscreen(!fullscreen)}
      />
    </>
  );
}
