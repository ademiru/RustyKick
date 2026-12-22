import { useEffect, useState } from "react";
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
  setLevel,
  setSpeed,
  setTheater,
  setVolume,
  toggleMute,
  togglePip,
  togglePlay,
  usePlayer,
  video,
} from "../state/player";
import { prefs } from "../state/prefs";
import { toggleChat, useChatShown, useCinema } from "../state/view";
import { IconButton, LiveDot, useNow } from "../ui/common";
import { Icon } from "../ui/Icon";
import { openMenu, type MenuItem } from "../ui/Menu";
import { openGrabs, openSettings } from "./panels";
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

export function SkipButtons() {
  const idle = usePlayer((s) => !s.source);
  return (
    <>
      <IconButton variant="glyph" className="vc-skip" icon="back10" tip={t("Back 10 seconds", "10 sn geri")} tipKey="←" disabled={idle} onClick={() => seekBy(-10)} />
      <IconButton variant="glyph" className="vc-skip" icon="fwd10" tip={t("Forward 10 seconds", "10 sn ileri")} tipKey="→" disabled={idle} onClick={() => seekBy(10)} />
    </>
  );
}

export function Timeline() {
  const source = usePlayer((s) => s.source);
  const playing = usePlayer((s) => s.phase === "playing");
  const behind = usePlayer((s) => s.behindLive);
  const dur = usePlayer((s) => s.duration) || 0;
  const { buffered, start, edge } = useStore(clock, (c) => c);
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
        disabled={edge - start < 3}
        format={(v) => (v > 0.98 ? t("Live", "Canlı") : `-${fmtClock((1 - v) * span)}`)}
        previewTime={(v) => start + v * span}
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
        previewTime={(v) => Math.min(v * dur, Math.max(0, dur - 0.1))}
        step={dur ? 10 / dur : 0.05}
        onCommit={(v) => seekTo(v * dur)}
      />
    </div>
  );
}

/** Where a recording or clip stands, out of how much. */
export function Position() {
  const at = useStore(clock, (c) => Math.floor(c.t));
  const dur = usePlayer((s) => s.duration) || 0;
  return (
    <span className="vc-island vc-time tnum">
      <b>{fmtClock(at)}</b>/<span>{fmtClock(dur)}</span>
    </span>
  );
}

/** Says how far behind the broadcast the picture is, and returns to live when it fell back. */
export function LiveButton() {
  const behind = usePlayer((s) => s.behindLive || !s.intent);
  useNow(1000);
  const latency = liveLatency();
  const { t: at, edge } = clock.get();
  const lag = Math.floor(edge - at);
  return (
    <button
      type="button"
      className="vc-island live-btn tnum"
      data-behind={behind ? "" : undefined}
      data-tip={behind ? t("Jump to live", "Yayının şu anına git") : t("Delay between the streamer and your screen", "Yayıncıyla ekranın arasındaki gecikme")}
      onClick={goLive}
    >
      {behind ? (
        <><LiveDot />{t("Back to live", "Canlıya dön")}{lag >= 3 && <span>-{fmtClock(lag)}</span>}</>
      ) : (
        <><LiveDot />{t("LIVE", "CANLI")}{latency !== null && <span>{fmtSeconds(latency)}</span>}</>
      )}
    </button>
  );
}

export function Volume() {
  const volume = useStore(prefs, (s) => s.volume);
  const muted = useStore(prefs, (s) => s.muted);
  const off = muted || volume === 0;
  return (
    <div className="pb-volume">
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

const SPEEDS = [0.5, 0.75, 1, 1.25, 1.5, 1.75, 2];
const qualityLabel = t("Quality", "Kalite");
const speedLabel = t("Speed", "Hız");

export function Quality() {
  const kind = usePlayer((s) => s.source?.kind);
  const levels = usePlayer((s) => s.levels);
  const level = usePlayer((s) => s.level);
  const activeLevel = usePlayer((s) => s.activeLevel);
  const speed = usePlayer((s) => s.speed);
  const stats = useStore(prefs, (s) => s.statsOpen);
  const active = levels.find((l) => l.index === activeLevel);
  const chosen = levels.find((l) => l.index === level);
  const vod = !!kind && kind !== "live";
  const items: MenuItem[] = [];
  if (levels.length) {
    items.push(
      { header: qualityLabel },
      {
        label: active && level === -1 ? t(`Auto (${active.label})`, `Otomatik (${active.label})`) : t("Auto", "Otomatik"),
        checked: level === -1,
        onSelect: () => setLevel(-1),
      },
      ...levels.map((l) => ({ label: l.label, checked: level === l.index, onSelect: () => setLevel(l.index) })),
    );
  }
  if (vod) {
    items.push(
      { header: speedLabel },
      ...SPEEDS.map((v) => ({ label: v === 1 ? "Normal" : fmtSpeed(v), checked: speed === v, onSelect: () => setSpeed(v) })),
    );
  }
  if (items.length) {
    items.push({ sep: true }, { label: t("Stream stats", "Yayın istatistikleri"), checked: stats, onSelect: () => prefs.set({ statsOpen: !stats }) });
  }
  return (
    <button
      type="button"
      className="pb-quality tnum"
      disabled={!items.length}
      data-tip={vod ? t("Quality and speed", "Kalite ve hız") : qualityLabel}
      onClick={(e) => openMenu(e.currentTarget, items, { side: "top", align: "end" })}
    >
      {(level === -1 ? active?.label : chosen?.label) ?? (vod ? speedLabel : qualityLabel)}
      {speed !== 1 && ` · ${fmtSpeed(speed)}`}
    </button>
  );
}

export function SettingsButton() {
  return (
    <IconButton
      variant="glyph"
      icon="settings"
      tip={t("Appearance and chat settings", "Görünüm ve sohbet ayarları")}
      data-popover-anchor=""
      onClick={(e) => openSettings(e.currentTarget, "view")}
    />
  );
}

/** Screenshot, recording and downloads for what is playing. */
export function CaptureButtons() {
  const source = usePlayer((s) => s.source);
  const recording = recordingOf(useGrabs(), source?.channel.slug);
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
      <IconButton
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
      />
      {source?.kind === "live" ? (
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
  return (
    <>
      <IconButton
        variant="glyph"
        icon="chat"
        className="vc-chat"
        tip={chatShown ? t("Hide chat", "Sohbeti gizle") : t("Show chat", "Sohbeti göster")}
        tipKey="C"
        active={chatShown}
        disabled={!available}
        onClick={toggleChat}
      />
      <IconButton
        variant="glyph"
        icon="mini"
        className="vc-pip"
        tip={pip ? t("Close the floating window", "Yüzen pencereyi kapat") : t("Float above other windows", "Diğer pencerelerin üstünde izle")}
        tipKey="P"
        active={pip}
        disabled={idle}
        onClick={() => void togglePip()}
      />
      <IconButton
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
      />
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
